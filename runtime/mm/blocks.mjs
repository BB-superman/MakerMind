import { packages, canonicalBlock } from './skill-catalog.mjs'
import {finishSchematic} from "./schematic-display.mjs";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { skillsDirectory } from "./skills.mjs";
import { canonicalSchematic } from "./wish.mjs";
import { manifestDirectory } from "./mutation.mjs";
import { normalizeProjectGraph } from "./review.mjs";

const execFileAsync = promisify(execFile);
const MAX_BLOCK_INSTANCES = 4;
const MAX_PARTS = 8;
const SAFE_VALUE = /^[A-Za-z0-9.+_-]{1,60}$/;
const SAFE_NET = /^[A-Za-z+_][A-Za-z0-9+_.-]{0,79}$/;
const SAFE_PROJECT_NAME = /^[^\\/:*?"<>|\x00-\x1f]{1,80}$/;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function cleanText(value, max = 300) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function safeName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function manifestPorts(recipe) {
  const ports = new Map();
  const powers = recipe.powers && typeof recipe.powers === "object" ? recipe.powers : {};
  for (const [net, style] of Object.entries(powers)) {
    ports.set(net, {
      name: net,
      direction: portDirection(net, style),
      powerStyle: style || null,
      source: "recipe-power",
    });
  }
  for (const part of recipe.parts || []) {
    const symbol = part.symbol;
    const connector =
      typeof symbol === "string"
        ? /TEST_POINT|PORT/i.test(symbol)
        : symbol && typeof symbol === "object"
          ? /HDR|CONN|TEST_POINT|PORT/i.test(`${symbol.name || ""} ${symbol.designator || ""}`)
          : false;
    if (!connector) continue;
    for (const net of Object.values(part.pins || {})) {
      if (!ports.has(net)) {
        let direction = portDirection(net, powers[net]);
        const symbolName =
          typeof symbol === "string" ? symbol : String(symbol?.name || symbol?.designator || "");
        if (/TEST_POINT/i.test(symbolName) && direction === "bidirectional") {
          direction = "output";
        }
        ports.set(net, {
          name: net,
          direction,
          powerStyle: powers[net] || null,
          source: "connector-or-testpoint",
        });
      }
    }
  }
  return [...ports.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function portDirection(net, powerStyle) {
  if (/GND|VSS|0V/i.test(net) || powerStyle === "down") return "ground";
  if (powerStyle === "up" || /^(?:\+|VIN|VCC|VDD|VBUS|3V3|5V)/i.test(net)) return "power";
  if (/OUT$/i.test(net)) return "output";
  if (/IN$/i.test(net)) return "input";
  return "bidirectional";
}

function buildManifest(recipe, recipePath, context) {
  const id = `${context.skillId}.${recipe.name}`;
  const sha256 = hashFile(recipePath);
  const allNets = [
    ...new Set(
      (recipe.parts || []).flatMap((part) => Object.values(part.pins || {}).map(String)),
    ),
  ].sort();
  return {
    schemaVersion: 1,
    id,
    name: recipe.name,
    title: recipe.blocks?.[0]?.title || recipe.name,
    version: `${context.skillVersion}+sha256:${sha256.slice(0, 12)}`,
    source: {
      kind: "official-easyeda-recipe",
      skillId: context.skillId,
      skillVersion: context.skillVersion,
      recipeName: recipe.name,
      recipePath: context.recipeRelativePath,
      sha256,
      license: context.license,
    },
    parameters: Object.entries(recipe.params || {}).map(([name, defaultValue]) => ({
      name,
      type: "string",
      default: String(defaultValue),
      required: false,
      pattern: SAFE_VALUE.source,
      description: `官方 recipe ${recipe.name} 参数 ${name}`,
    })),
    ports: manifestPorts(recipe),
    nets: allNets,
    parts: (recipe.parts || []).map((part) => ({
      ref: part.id,
      symbol: typeof part.symbol === "string" ? part.symbol : part.symbol?.name || "",
      footprint:
        typeof part.footprint === "string"
          ? part.footprint
          : part.footprint?.name || "",
      defaultValue: part.value || "",
      pins: { ...(part.pins || {}) },
    })),
    constraints: {
      maxInstancesPerProject: MAX_BLOCK_INSTANCES,
      maxTotalParts: MAX_PARTS,
      officialRecipeRequired: true,
      requiresDeviceBinding: Boolean(recipe.bind || recipe.deviceClass),
      instantiation: "schematic-only-candidate",
      pcbRouting: "not-in-module-library",
    },
    validationCases: [
      {
        id: "default-ports-and-nets",
        params: Object.fromEntries(
          Object.entries(recipe.params || {}).map(([name, value]) => [name, String(value)]),
        ),
        expectedParts: (recipe.parts || []).map((part) => part.id),
        expectedPorts: manifestPorts(recipe).map((port) => port.name),
        expectedNets: allNets,
      },
    ],
  };
}

export class BlockRegistry {
  constructor({ directory, skillsRoot, now = Date.now }) {
    this.directory = directory ? resolve(directory) : "";
    this.skillsRoot = resolve(skillsRoot || skillsDirectory());
    this.now = now;
    this.blocks = new Map();
    this.loaded = false;
  }

  async init() {
    if (this.loaded) return;
    const skillRoot = join(this.skillsRoot, packages.project);
    const recipeDirectory = join(skillRoot, "recipe");
    const packageJson = JSON.parse(readFileSync(join(skillRoot, "package.json"), "utf8"));
    const context = {
      skillId: "makermind-engine",
      skillVersion: String(packageJson.version || "unknown"),
      license: String(packageJson.license || "MIT"),
      recipeRelativePath: "",
    };
    const names = readdirSync(recipeDirectory)
      .filter((name) => name.endsWith(".json"))
      .sort();
    for (const name of names) {
      const path = join(recipeDirectory, name);
      let recipe;
      try {
        recipe = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        continue;
      }
      if (!recipe?.name || !Array.isArray(recipe.parts) || !recipe.parts.length) continue;
      const manifest = buildManifest(recipe, path, {
        ...context,
        recipeRelativePath: `recipe/${name}`,
      });
      this.blocks.set(manifest.id, { manifest, recipe });
    }
    if (!this.blocks.size) throw Error("官方标准电路模块目录为空");
    if (this.directory) {
      mkdirSync(this.directory, { recursive: true });
      const index = {
        schemaVersion: 1,
        generatedAt: this.now(),
        skillVersion: context.skillVersion,
        blocks: [...this.blocks.values()].map((item) => item.manifest),
      };
      const path = join(this.directory, "index.json");
      writeFileSync(path + ".tmp", JSON.stringify(index, null, 2));
      renameSync(path + ".tmp", path);
    }
    this.loaded = true;
  }

  async list() {
    await this.init();
    return [...this.blocks.values()]
      .map((item) => clone(item.manifest))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  async get(id) {
    await this.init();
    const item = this.blocks.get(canonicalBlock(id));
    return item ? clone(item.manifest) : null;
  }

  async raw(id) {
    await this.init();
    const item = this.blocks.get(canonicalBlock(id));
    return item ? clone(item.recipe) : null;
  }
}

function normalizeInstance(input, manifest) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Error("模块实例格式无效");
  }
  const allowedKeys = new Set(["blockId", "params", "netRenames"]);
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    throw Error("模块实例包含未允许字段");
  }
  if (canonicalBlock(input.blockId) !== manifest.id) throw Error("模块实例与清单不一致");
  const params = input.params && typeof input.params === "object" ? input.params : {};
  const allowedParams = new Map(
    manifest.parameters.map((parameter) => [parameter.name, parameter]),
  );
  const normalizedParams = {};
  for (const parameter of manifest.parameters) {
    normalizedParams[parameter.name] = parameter.default;
  }
  for (const [name, value] of Object.entries(params)) {
    if (!allowedParams.has(name)) throw Error(`模块 ${manifest.name} 没有参数 ${name}`);
    const text = String(value);
    if (!SAFE_VALUE.test(text)) throw Error(`模块参数 ${name} 值无效`);
    normalizedParams[name] = text;
  }
  const netRenames = input.netRenames && typeof input.netRenames === "object"
    ? input.netRenames
    : {};
  for (const [from, to] of Object.entries(netRenames)) {
    if (!manifest.nets.includes(from)) throw Error(`模块 ${manifest.name} 没有网络 ${from}`);
    if (!SAFE_NET.test(String(to))) throw Error(`模块网络重命名无效：${from}`);
  }
  return {
    blockId: manifest.id,
    params: normalizedParams,
    netRenames: Object.fromEntries(
      Object.entries(netRenames).map(([from, to]) => [from, String(to)]),
    ),
  };
}

function expectedInstanceConnections(manifest, instance, applyResult) {
  const renames = applyResult?.renames || {};
  const netRenames = applyResult?.netRenames || {};
  const parts = manifest.parts.map((part) => {
    const actualRef = String(renames[part.ref] || part.ref);
    const pins = Object.fromEntries(
      Object.entries(part.pins || {}).map(([pin, net]) => [
        pin,
        String(instance.netRenames[net] || netRenames[net] || net),
      ]),
    );
    return { originalRef: part.ref, actualRef, pins };
  });
  const ports = manifest.ports.map((port) => ({
    ...port,
    originalName: port.name,
    name: String(instance.netRenames[port.name] || netRenames[port.name] || port.name),
  }));
  return { parts, ports, appliedRenames: renames, appliedNetRenames: netRenames };
}

function validateReadback(graph, expectedInstances) {
  const componentsByRef = new Map(
    (graph.components || []).map((component) => [component.ref, component]),
  );
  const netByName = new Map((graph.nets || []).map((net) => [net.name, net]));
  const mismatches = [];
  const checkedParts = [];
  const checkedPorts = [];
  for (const instance of expectedInstances) {
    for (const part of instance.connections.parts) {
      const actual = componentsByRef.get(part.actualRef);
      if (!actual) {
        mismatches.push(`缺少器件 ${part.actualRef}`);
        continue;
      }
      for (const [pin, expectedNet] of Object.entries(part.pins)) {
        const actualPin = (actual.pins || []).find((item) => String(item.number) === String(pin));
        const actualNet = actualPin?.net || "";
        if (actualNet !== expectedNet) {
          mismatches.push(`${part.actualRef}.${pin} 期望网络 ${expectedNet}，实际 ${actualNet || "未连接"}`);
        }
        checkedParts.push({ ref: part.actualRef, pin, net: actualNet });
      }
    }
    for (const port of instance.connections.ports) {
      const net = netByName.get(port.name);
      const attached = Boolean(
        net &&
          instance.connections.parts.some((part) =>
            Object.values(part.pins).includes(port.name),
          ),
      );
      if (!attached) mismatches.push(`端口 ${port.name} 没有声明连接到模块实例`);
      checkedPorts.push({
        blockId: instance.manifest.id,
        name: port.name,
        direction: port.direction,
        present: Boolean(net),
      });
    }
  }
  return {
    status: mismatches.length ? "failed" : "passed",
    mismatches,
    checkedParts,
    checkedPorts,
    componentCount: graph.components?.length || 0,
    netCount: graph.nets?.length || 0,
  };
}

export class BlockService {
  constructor({
    registry,
    root,
    nodeExecutable = process.execPath,
    inspector,
    now = Date.now,
    createId = randomUUID,
  }) {
    this.registry = registry;
    this.root = resolve(root);
    this.nodeExecutable = nodeExecutable;
    this.inspector = inspector;
    this.now = now;
    this.createId = createId;
  }

  skillRoot() {
    return resolve(this.registry.skillsRoot, packages.project);
  }

  async runOfficialScript(name, args, signal, allowFindings=false) {
    const script = resolve(this.skillRoot(), "scripts", name);
    if (!existsSync(script)) throw Error(`官方脚本不可用：${name}`);
    try {
      const result = await execFileAsync(this.nodeExecutable, [script, ...args], {
        cwd: this.root,
        windowsHide: true,
        timeout: 180000,
        maxBuffer: 4 * 1024 * 1024,
        signal,
        env: { ...process.env, NO_COLOR: "1" },
      });
      return { stdout: String(result.stdout || ""), stderr: String(result.stderr || "") };
    } catch (error) {
      if(allowFindings && error.code===1 && error.stdout)return {stdout:String(error.stdout),stderr:String(error.stderr||"")};
      const detail = cleanText(`${error?.stderr || ""}\n${error?.stdout || ""}`).slice(-1200);
      throw Error(detail || error?.message || `官方脚本 ${name} 失败`);
    }
  }

  async buildSchematic(resolved,name,workRoot,candidateRoot,signal,preparePcb,inspectGeometry,explicitPlace) {
    const blocks = (resolved.blocks || []).filter(
      (block) => Array.isArray(block.parts) && block.parts.length,
    );
    const assigned = new Set(blocks.flatMap((block) => block.parts));
    const leftovers = (resolved.parts || [])
      .map((part) => part.id)
      .filter((id) => !assigned.has(id));
    if (leftovers.length) blocks.push({ title: "CIRCUIT", parts: leftovers });
    const initialPlace = {};
    let cursorY = 650;
    for (const block of blocks) {
      const rows = Math.ceil(block.parts.length / 4);
      block.parts.forEach((ref, index) => {
        initialPlace[ref] = [
          160 + (index % 4) * 230,
          cursorY - Math.floor(index / 4) * 220,
          0,
        ];
      });
      cursorY -= rows * 220 + 40;
    }
    const skeleton = {
      ...resolved,
      blocks,
      sch: { place: explicitPlace ?? initialPlace },
      pcb: {
        ...(resolved.pcb && typeof resolved.pcb === "object" ? resolved.pcb : {}),
        mode: "routed",
        place: resolved.pcb?.place ?? initialPlace,
      },
    };
    const skeletonPath = join(workRoot, "skeleton.json");
    writeFileSync(skeletonPath, JSON.stringify(skeleton, null, 2), "utf8");
    const { stdout: geometryOutput } = await this.runOfficialScript(
      "build.js",
      ["--design", skeletonPath, "--dir", join(workRoot, "geometry-only"), "--geometry"],
      signal,
    );
    let geometry;
    try {
      geometry = JSON.parse(geometryOutput);
    } catch {
      throw Error("官方模块几何读取失败");
    }
    inspectGeometry?.(geometry);
    const design = {
      ...resolved,
      name,
      sch: canonicalSchematic(resolved, geometry, explicitPlace),
      pcb: {
        ...(resolved.pcb && typeof resolved.pcb === "object" ? resolved.pcb : {}),
        mode: "routed",
        place: resolved.pcb?.place ?? initialPlace,
      },
    };
    if(preparePcb)await preparePcb(design,geometry);
    const designPath = join(workRoot, "design.json");
    const candidatePath = join(candidateRoot, `${name}.eprj3`);
    const reportPath = join(workRoot, "build-report.json");
    writeFileSync(designPath, JSON.stringify(design, null, 2), "utf8");
    await this.runOfficialScript(
      "build.js",
      [
        "--design",
        designPath,
        "--dir",
        candidatePath,
        ...(preparePcb?[]:["--schematic-only"]),
        "--report",
        reportPath,
        "--quiet",
      ],
      signal,
    );
    if (!existsSync(candidatePath)) throw Error("官方模块构建未生成候选工程");
    await finishSchematic(this,candidatePath,design,designPath,reportPath,signal);
    return candidatePath;
  }

  async instantiate({ projectName, modules, signal = AbortSignal.timeout(180000) }) {
    await this.registry.init();
    const name = cleanText(projectName, 80);
    if (!SAFE_PROJECT_NAME.test(name)) throw Error("模块候选工程名称无效");
    if (!Array.isArray(modules) || modules.length < 1 || modules.length > MAX_BLOCK_INSTANCES) {
      throw Error(`一次模块组合必须包含 1 到 ${MAX_BLOCK_INSTANCES} 个模块`);
    }
    const manifests = [];
    const instances = [];
    let totalParts = 0;
    for (const input of modules) {
      const blockId = cleanText(input?.blockId, 160);
      const manifest = await this.registry.get(blockId);
      if (!manifest) throw Error(`标准模块不存在：${blockId}`);
      if (manifest.constraints?.requiresDeviceBinding) {
        throw Error(`模块 ${manifest.name} 需要器件绑定，当前标准模块实例化暂不支持`);
      }
      instances.push(normalizeInstance(input, manifest));
      manifests.push(manifest);
      totalParts += manifest.parts.length;
    }
    if (totalParts > MAX_PARTS) {
      throw Error(`模块组合总器件数 ${totalParts} 超过当前官方原理图上限 ${MAX_PARTS}`);
    }
    const id = this.createId();
    const transactionRoot = resolve(this.root, id);
    if (!transactionRoot.startsWith(this.root)) throw Error("模块候选目录越界");
    mkdirSync(transactionRoot, { recursive: true });
    const workRoot = join(transactionRoot, "work");
    const candidateRoot = join(transactionRoot, "candidate");
    mkdirSync(workRoot, { recursive: true });
    mkdirSync(candidateRoot, { recursive: true });
    let target = join(workRoot, "empty.json");
    writeFileSync(target, "{}", "utf8");
    const applyResults = [];
    for (let index = 0; index < instances.length; index++) {
      const instance = instances[index];
      const manifest = manifests[index];
      const output = join(workRoot, `module-${index + 1}.json`);
      const args = [
        "apply",
        manifest.name,
        "--to",
        target,
        "--out",
        output,
        "--json",
      ];
      const paramText = Object.entries(instance.params)
        .map(([key, value]) => `${key}=${value}`)
        .join(",");
      if (paramText) args.push("--set", paramText);
      const netText = Object.entries(instance.netRenames)
        .map(([from, to]) => `${from}=${to}`)
        .join(",");
      if (netText) args.push("--net", netText);
      const { stdout } = await this.runOfficialScript("recipe.js", args, signal);
      let applyResult;
      try {
        applyResult = JSON.parse(stdout);
      } catch {
        throw Error(`官方 recipe ${manifest.name} 未返回有效 JSON`);
      }
      applyResults.push(applyResult);
      target = output;
    }
    const resolved = JSON.parse(readFileSync(target, "utf8"));
    resolved.name = name;
    resolved.board = {
      width: Number(resolved.board?.width) || 1200,
      height: Number(resolved.board?.height) || 800,
      layers: Number(resolved.board?.layers) || 2,
    };
    const candidatePath=await this.buildSchematic(resolved,name,workRoot,candidateRoot,signal);
    const expectedInstances = instances.map((instance, index) => ({
      manifest: manifests[index],
      instance,
      connections: expectedInstanceConnections(
        manifests[index],
        instance,
        applyResults[index],
      ),
    }));
    if (typeof this.inspector !== "function") {
      throw Error("缺少候选工程回读适配器");
    }
    const rawGraph = await this.inspector(candidatePath);
    const graph = normalizeProjectGraph(rawGraph);
    const validation = validateReadback(graph, expectedInstances);
    const candidateManifest = await manifestDirectory(candidatePath);
    const transaction = {
      schemaVersion: 1,
      id,
      projectName: name,
      createdAt: this.now(),
      candidatePath,
      candidateFingerprint: candidateManifest.fingerprint,
      modules: expectedInstances.map((item, index) => ({
        blockId: item.manifest.id,
        blockVersion: item.manifest.version,
        blockSha256: item.manifest.source.sha256,
        license: item.manifest.source.license,
        params: item.instance.params,
        netRenames: item.instance.netRenames,
        addedParts: applyResults[index]?.addedParts || [],
        renames: applyResults[index]?.renames || {},
        ports: item.connections.ports,
      })),
      validation,
    };
    const manifestPath = join(transactionRoot, "instance.json");
    writeFileSync(manifestPath + ".tmp", JSON.stringify(transaction, null, 2));
    renameSync(manifestPath + ".tmp", manifestPath);
    if (validation.status !== "passed") {
      const failure = Error(`模块候选回读不一致：${validation.mismatches.slice(0, 6).join("；")}`);
      failure.validation = validation;
      failure.candidatePath = candidatePath;
      throw failure;
    }
    return transaction;
  }
}

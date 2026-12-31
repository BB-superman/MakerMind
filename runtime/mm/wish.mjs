import {scoreLayout} from "./layout-score.mjs";
import {runRecipePcb,requireExplicitRoute,reviewRecipeRoute} from "./recipe-pcb-loop.mjs";
import {checkReferenceCircuit} from "./circuit-references.mjs";
import {recommendBench} from "./functional-wish.mjs";
import { previewOnlineParts } from "./online-parts.mjs";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { chat } from "./model.mjs";
import { cp } from "node:fs/promises";
import { manifestDirectory } from "./mutation.mjs";
import { inspectSkill, skillsDirectory } from "./skills.mjs";

const execFileAsync = promisify(execFile);
const MARKER = ".makermind-wish.json";
const MAX_WISH_LENGTH = 4000;
const MAX_DESIGN_BYTES = 768 * 1024;
const MAX_MODEL_REPLY_BYTES = 2 * 1024 * 1024;

const TOP_LEVEL_FIELDS = new Set([
  "name",
  "schematic",
  "sheet",
  "sheetName",
  "sheetNames",
  "pcbName",
  "board",
  "sch",
  "frame",
  "powers",
  "nets",
  "netClasses",
  "blocks",
  "parts",
  "pcb",
  "sheets",
  "expect",
  "meta",
  "autoNC",
]);
const PRESET_SYMBOLS = new Set([
  "RES",
  "CAP",
  "IND",
  "DIODE",
  "LED",
  "TEST_POINT",
  "GND",
  "PGND",
  "AGND",
  "5V",
  "VCC",
  "PORT_IN",
  "PORT_OUT",
  "PORT_BI",
  "OFFPAGE_IN",
  "OFFPAGE_OUT",
  "OFFPAGE_BI",
]);
const PRESET_FOOTPRINTS = new Set([
  "R0402",
  "R0603",
  "C0402",
  "C0603",
  "L0402",
  "L0603",
  "LED0603",
  "SMA",
  "TP0.5",
]);

function cleanText(value) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
}

function validateProjectName(rawName) {
  const name = cleanText(rawName);
  if (!name) throw Error("请输入工程名称");
  if (name.length > 100) throw Error("工程名称不能超过 100 个字符");
  if (
    /[<>:"/\\|?*]/.test(name) ||
    /[. ]$/.test(name) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) {
    throw Error("工程名称不能含路径分隔符或 Windows 保留字符，也不能以点或空格结尾");
  }
  return name;
}

function errorWithCode(code, message) {
  const error = Error(message);
  error.code = code;
  return error;
}

function messageOf(error) {
  return cleanText(error?.message || String(error || "未知错误")).slice(0, 500);
}

export async function renameDirectoryWithRetry(
  source,
  target,
  { rename = renameSync, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), attempts = 80, delay = 250 } = {},
) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      rename(source, target);
      return attempt;
    } catch (error) {
      lastError = error;
      if (!["EBUSY", "EPERM", "EACCES"].includes(error?.code) || attempt === attempts) throw error;
      await wait(Math.min(1000, delay + (attempt - 1) * 50));
    }
  }
  throw lastError;
}

export async function publishVerifiedProject(source, target, signal, move = renameDirectoryWithRetry) {
  if (existsSync(target)) throw Error("目标工程已存在");
  signal.throwIfAborted();
  try {
    await move(source, target, { attempts: 5 });
    return;
  } catch (error) {
    if (!["EBUSY", "EPERM", "EACCES"].includes(error?.code)) throw error;
  }
  // Windows can keep an EDA directory handle after session close. Publish only
  // a byte-identical snapshot, under a new name never opened by the editor.
  const snapshot = join(resolve(source, ".."), "publish-" + randomUUID());
  const before = await manifestDirectory(source);
  signal.throwIfAborted();
  await cp(source, snapshot, { recursive: true, force: false, errorOnExist: true });
  for (const path of [snapshot, source]) {
    if ((await manifestDirectory(path)).fingerprint !== before.fingerprint)
      throw Error("发布期间工程文件发生变化，请重新校验");
  }
  signal.throwIfAborted();
  if (existsSync(target)) throw Error("目标工程已存在");
  await renameDirectoryWithRetry(snapshot, target, { attempts: 8 });
}

function isSafeRelative(root, target) {
  const rel = relative(resolve(root), resolve(target));
  return Boolean(rel) && !rel.startsWith("..") && !isAbsolute(rel);
}

function assertSafeJson(value, depth = 0) {
  if (depth > 48) throw Error("AI 返回的 design.json 嵌套过深");
  if (typeof value === "string") {
    if (value.length > 20000) throw Error("AI 返回的 design.json 含过长文本字段");
    return;
  }
  if (value === null || typeof value === "boolean" || typeof value === "number") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw Error("AI 返回的 design.json 含非法数值");
    }
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 20000) throw Error("AI 返回的 design.json 数组过大");
    for (const item of value) assertSafeJson(item, depth + 1);
    return;
  }
  if (!value || typeof value !== "object") throw Error("AI 返回的 design.json 含不支持的值");
  for (const [key, item] of Object.entries(value)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      throw Error("AI 返回的 design.json 含禁用字段");
    }
    assertSafeJson(item, depth + 1);
  }
}

function parseModelJson(text) {
  if (typeof text !== "string" || !text.trim()) throw Error("模型没有返回 design.json");
  if (Buffer.byteLength(text, "utf8") > MAX_MODEL_REPLY_BYTES) {
    throw Error("模型返回内容过大，请缩小本次许愿范围");
  }
  const source = text.trim().replace(/^\uFEFF/, "");
  const candidates = [];
  const fenced = [...source.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const match of fenced) candidates.push(match[1].trim());
  candidates.push(source);
  const first = source.indexOf("{");
  const last = source.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(source.slice(first, last + 1));
  let parsed;
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) break;
    } catch {}
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw errorWithCode("MM_MODEL_JSON", "模型回复不是可解析的 design.json。请把需求写得更具体后重试");
  }
  if (typeof parsed.error === "string" || typeof parsed.unsupported === "string") {
    throw errorWithCode(
      "MM_MODEL_REFUSED",
      cleanText(parsed.error || parsed.unsupported).slice(0, 500) || "当前需求无法生成",
    );
  }
  return parsed;
}

export function validateWishDesign(input, projectName) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Error("design.json 必须是 JSON 对象");
  }
  assertSafeJson(input);
  const unknown = Object.keys(input).filter((key) => !TOP_LEVEL_FIELDS.has(key));
  if (unknown.length) {
    throw Error("design.json 含未允许字段：" + unknown.slice(0, 6).join("、"));
  }
  if (!Array.isArray(input.parts) || input.parts.length < 1 || input.parts.length > 96) {
    throw Error("本次许愿支持 1 至 96 个器件，请缩小或拆分设计");
  }
  for (const part of input.parts) {
    if (!part || typeof part !== "object" || Array.isArray(part)) throw Error("design.json 的器件项无效");
    const symbolName = typeof part.symbol === "string" ? part.symbol : part.symbol?.name || "";
    if (symbolName && PRESET_SYMBOLS.has(symbolName)) {
      if (typeof part.symbol !== "string") {
        throw Error(`器件 ${part.id || "?"} 的符号 "${symbolName}" 是官方预设，请直接写字符串 "symbol":"${symbolName}"，不要展开重画引脚`);
      }
    }
    const footprintName = typeof part.footprint === "string" ? part.footprint : part.footprint?.name || "";
    if (footprintName && PRESET_FOOTPRINTS.has(footprintName)) {
      if (typeof part.footprint !== "string") {
        throw Error(`器件 ${part.id || "?"} 的封装 "${footprintName}" 是官方预设，请直接写字符串 "footprint":"${footprintName}"`);
      }
    }
    const needsEngineeringValue =
      ["RES", "CAP", "IND", "DIODE", "LED"].includes(symbolName) ||
      /^(?:R|C|L|D)\d+$/i.test(String(part.id || ""));
    if (needsEngineeringValue) {
      const partValue = cleanText(part.value);
      if (
        !partValue ||
        partValue === footprintName ||
        partValue.toUpperCase() === symbolName.toUpperCase()
      ) {
        throw Error(`器件 ${part.id || "?"} 必须填写真实 value（如 1k、100nF、RED 或器件型号），不能留空或照抄封装/符号名`);
      }
    }
    if (
      symbolName === "LED" &&
      (part.polarity?.["1"] !== "+" || part.polarity?.["2"] !== "-")
    ) {
      throw Error(`LED 器件 ${part.id || "?"} 必须声明 polarity {"1":"+","2":"-"}，防止原理图极性接反`);
    }
  }
  const serialized = JSON.stringify(input);
  if (Buffer.byteLength(serialized, "utf8") > MAX_DESIGN_BYTES) {
    throw Error("design.json 过大，请缩小本次许愿范围");
  }
  if (input.pcb === false) {
    throw Error("MakerMind 许愿生成需要同时交付原理图和 PCB，不能只生成原理图");
  }
  if (input.pcb && typeof input.pcb === "object" && input.pcb.mode === "placed-only") {
    throw Error("MakerMind 许愿生成需要完成布线，不能以 placed-only 草案交付");
  }
  const board = input.board;
  if (
    !board ||
    typeof board !== "object" ||
    !Number.isFinite(Number(board.width)) ||
    !Number.isFinite(Number(board.height)) ||
    Number(board.width) <= 0 ||
    Number(board.height) <= 0 ||
    Number(board.width) > 100000 ||
    Number(board.height) > 100000
  ) {
    throw Error("design.json 必须声明有效的 board.width 和 board.height（mil）");
  }
  return { ...input, name: projectName };
}

let cachedGuide = "";

export function authoringGuide() {
  if (cachedGuide) return cachedGuide;
  const skill = inspectSkill("easyeda-eprj3-skill", "SKILL.md");
  const layout = inspectSkill("easyeda-eprj3-skill", "docs/ai-layout.md");
  const build = inspectSkill("easyeda-eprj3-skill", "docs/build.md");
  const blink = inspectSkill("easyeda-eprj3-skill", "test/fixtures/blink.json");
  const resistorLink = inspectSkill("easyeda-eprj3-skill", "test/fixtures/ai-resistor-link.json");
  const hashes = [skill.sha256, layout.sha256, build.sha256, blink.sha256, resistorLink.sha256];
  cachedGuide = [
    "以下是已安装并经过本地验证的嘉立创官方 easyeda-eprj3 Skill。请严格遵守其规则，不要改为自行拼装 .eprj3 源记录。",
    `Generator: ${skill.skill.name}@${skill.skill.version} · SHA-256 ${createHash("sha256").update(hashes.join(":")).digest("hex").slice(0, 16)}`,
    "",
    "=== easyeda-eprj3/SKILL.md ===",
    skill.text,
    "",
    "=== easyeda-eprj3/docs/ai-layout.md ===",
    layout.text,
    "",
    "=== easyeda-eprj3/docs/build.md ===",
    build.text,
    "",
    "=== 官方已通过回归的完整布局示例 test/fixtures/blink.json ===",
    blink.text,
    "",
    "=== 官方已通过回归的完整布局示例 test/fixtures/ai-resistor-link.json ===",
    resistorLink.text,
  ].join("\n");
  return cachedGuide;
}

const SUPPORTED_RECIPE_MAX_PARTS = 8;

function supportedRecipes(catalog) {
  return catalog.filter((recipe) => !recipe.deviceClass && Array.isArray(recipe.parts) && recipe.parts.length <= SUPPORTED_RECIPE_MAX_PARTS);
}

function recipePlanPrompt(projectName, catalog) {
  const recipes = supportedRecipes(catalog).map((recipe) => ({
    name: recipe.name,
    title: recipe.title,
    blocks: recipe.blocks,
    parts: recipe.parts,
    nets: recipe.nets,
    params: recipe.params,
    board: recipe.board,
  }));
  return `你是 MakerMind 的硬件方案规划阶段。不要自行发明原理图拓扑，必须从嘉立创官方 easyeda-eprj3 Skill 已验证的 recipe 电路块中选择能完整满足目标的一项，禁止以局部电路代替整机。

可用官方电路块：
${JSON.stringify(recipes, null, 2)}

规则：
1. 只输出一个 JSON 对象，不要 Markdown、解释、命令或 JavaScript。
2. 成功方案只允许顶层字段 recipe、set、net、board、pcb、inputVoltage。用户通常只描述功能，自行推导拓扑、数量和常用标准阻容值，保留明确约束。ADC 信号衰减可选 divider，额外用 inputVoltage 给出输入电压数字（V），禁止用分压器供电。divider 的 set.upperR 为上臂 R1，set.lowerR 为下臂 R2，按 Vout=Vin×R2/(R1+R2) 选择常见标准值，如 15k、10k，保持目标分压比。传感器高频去噪可推荐 rc-lowpass，按信号带宽选值。不要因未指定器件或数量拒绝规划。recipe 为所选电路块的 name 字符串，绝不输出 name 字段。set 的键必须逐字复制所选电路块 params 的键（区分大小写，不能用器件位号代替）。默认值符合要求时省略 set。net 仅用于映射官方网络名。
3. board 指定 width、height（mil）和 layers（2、4 或 6）；不提供时使用 recipe 默认板框。
4. pcb.place 必须为所选 recipe 的每个器件给出顶层 [x,y,angle]。坐标必须在板框内并给连接器、焊盘和走线留空间；统一用 rotation 0 或 90/180/270。
5. 不输出 parts、pins、封装或铜线。拓扑、器件值、封装和参数由官方 recipe.js 在本地生成，原理图由官方增强原理图 Skill 的“模块框 + 网标/端口短引线扇出”规范生成，PCB 下一阶段再依据真实焊盘几何布线。
6. 如果用户需求不在可用官方电路块内，输出 {"error":"明确说明目前只支持哪些已列出的官方标准电路块，并指出缺少哪项能力"}。
当前工程名：${JSON.stringify(projectName)}
`;
}

function routePrompt(wish, design, geometry) {
  const footprints = Array.isArray(geometry?.footprints)
    ? geometry.footprints.map((footprint) => ({
        ref: footprint.ref,
        bbox: footprint.bbox,
        place: design.pcb.place[footprint.ref],
        pads: (footprint.pads || []).map((pad) => ({
          num: pad.num,
          net: pad.net,
          boardAt: pad.boardAt,
        })),
      }))
    : [];
  return `${authoringGuide()}

=== 阶段二：只完成 PCB 显式布线 ===
官方 recipe.js 已生成可信的器件与网络数据；MakerMind 已用官方增强原理图 Skill 的模块框、短引线和网标/端口扇出方法生成原理图。--geometry 已返回真实焊盘坐标，下面 Routing Geometry 中的 boardAt 是每根铜线必须精确使用的绝对坐标。

请只输出一个 JSON 对象，格式严格为：
{"pcb":{"tracks":[{"net":"NET","layer":1,"width":12,"points":[[x,y],...]}],"vias":[{"net":"NET","at":[x,y],"diameter":26,"drill":12}]}}
不要输出 parts、sch、pcb.place、pcb.mode、解释或 Markdown。不得生成 JavaScript、命令或脚本路径。
要求：
- 每个有多个焊盘且未通过同一焊盘重合连接的网络都必须用同层连续 copper track 连通；换层必须用 via。
- 走线起点/终点精确落在 Geometry 的 boardAt 焊盘坐标；不要只靠同名网络不画铜。
- 不同网络保持间距，不从其他网络的焊盘或铜线上穿过；线宽遵守 design.pcb.rules/default，电源网络可适当加宽。
- vias 使用合理直径与 drill，不得放到焊盘上造成焊接问题。
- 这是受控几何路由，不是自由发挥原理图；原理图和器件已由官方数据固定。

当前工程：${JSON.stringify(design.name)}
用户许愿：${JSON.stringify(wish)}
板框：${JSON.stringify(design.board)}
网络：${JSON.stringify([...new Set((design.parts || []).flatMap((part) => Object.values(part.pins || {})))].sort())}
Routing Geometry：
${JSON.stringify({ board: design.board, footprints }, null, 2)}
`;
}

function validateRecipePlan(raw, catalog) {
  const allowed = new Set(["recipe", "set", "net", "board", "pcb", "inputVoltage", "error"]);
  const unknown = Object.keys(raw).filter((key) => !allowed.has(key));
  if (unknown.length) throw Error("方案含未允许字段：" + unknown.join("、"));
  if (typeof raw.error === "string") {
    throw errorWithCode("MM_MODEL_REFUSED", cleanText(raw.error) || "当前需求没有匹配的官方 recipe");
  }
  const recipe = supportedRecipes(catalog).find((item) => item.name === raw.recipe);
  if (!recipe) throw Error("必须选择可用官方 recipe，不得自创拓扑");
  const set = raw.set && typeof raw.set === "object" && !Array.isArray(raw.set) ? raw.set : {};
  for (const [key, value] of Object.entries(set)) {
    if (!Object.hasOwn(recipe.params || {}, key)) throw Error(`recipe ${recipe.name} 没有参数 ${key}`);
    const text = String(value);
    if (!text || text.length > 80 || /[=,\r\n]/.test(text)) throw Error(`recipe 参数 ${key} 的值无效`);
  }
  const net = raw.net && typeof raw.net === "object" && !Array.isArray(raw.net) ? raw.net : {};
  for (const [from, to] of Object.entries(net)) {
    if (!recipe.nets.includes(from)) throw Error(`recipe ${recipe.name} 没有网络 ${from}`);
    if (typeof to !== "string" || !/^[+A-Za-z0-9_.-]{1,60}$/.test(to)) throw Error(`网络映射 ${from} 的目标名称无效`);
  }
  const sourceBoard = recipe.board && Number.isFinite(Number(recipe.board.width)) && Number.isFinite(Number(recipe.board.height))
    ? recipe.board
    : { width: 1000, height: 700, layers: 2 };
  const board = raw.board && typeof raw.board === "object" && !Array.isArray(raw.board) ? raw.board : {};
  const width = Number(board.width ?? sourceBoard.width);
  const height = Number(board.height ?? sourceBoard.height);
  const layers = Number(board.layers ?? sourceBoard.layers ?? 2);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 250 || height < 200 || width > 12000 || height > 12000) {
    throw Error("PCB 板框尺寸无效，需在 250×200 至 12000×12000 mil 范围内");
  }
  if (![2, 4, 6].includes(layers)) throw Error("PCB 层数只支持 2、4 或 6");
  const place = raw.pcb?.place;
  if (!place || typeof place !== "object" || Array.isArray(place)) throw Error("必须提供 pcb.place 器件坐标");
  if (Object.keys(place).sort().join(",") !== [...recipe.parts].sort().join(",")) {
    throw Error("pcb.place 必须且只能覆盖所选 recipe 的全部器件：" + recipe.parts.join("、"));
  }
  const normalizedPlace = {};
  for (const ref of recipe.parts) {
    const pos = place[ref];
    if (!Array.isArray(pos) || pos.length !== 3 || pos.some((value) => !Number.isFinite(Number(value)))) {
      throw Error(`pcb.place.${ref} 必须是 [x,y,angle]`);
    }
    const [x, y, angle] = pos.map(Number);
    if (x < 50 || y < 50 || x > width - 50 || y > height - 50) throw Error(`pcb.place.${ref} 超出板框安全范围`);
    if (![0, 90, 180, 270].includes(angle)) throw Error(`pcb.place.${ref} 角度无效`);
    normalizedPlace[ref] = [x, y, angle];
  }
  return { recipe: recipe.name, set: Object.fromEntries(Object.entries(set).map(([k, v]) => [k, String(v)])), net: Object.fromEntries(Object.entries(net).map(([k,v])=>[k,String(v)])), board: { width, height, layers }, pcb: { place: normalizedPlace } };
}

export function canonicalSchematic(design, geometry, explicitPlace) {
  const parts = Array.isArray(design.parts) ? design.parts : [];
  if (!explicitPlace && parts.length > SUPPORTED_RECIPE_MAX_PARTS) throw Error(`首版标准原理图最多支持 ${SUPPORTED_RECIPE_MAX_PARTS} 个器件`);
  const place = {};
  const blockFrames = {};
  const blocks = (design.blocks || []).filter((block) => Array.isArray(block.parts) && block.parts.length);
  const assigned = new Set(blocks.flatMap((block) => block.parts));
  const leftovers = parts.map((part) => part.id).filter((id) => !assigned.has(id));
  if (leftovers.length) blocks.push({ title: "CIRCUIT", parts: leftovers });
  let cursorY = 650;
  for (const block of blocks) {
    const rows = Math.ceil(block.parts.length / 4);
    block.parts.forEach((ref, index) => {
      const row = Math.floor(index / 4);
      const column = index % 4;
      place[ref] = explicitPlace?.[ref] ?? [160 + column * 230, cursorY - row * 220, 0];
    });
    cursorY -= rows * 220 + 40;
  }
  const geometryParts = new Map((geometry.parts || []).map((part) => [part.ref, part]));
  const wires = [];
  const flags = [];
  const ports = [];
  const pointByNet = new Map();
  const direction = { 0: [-1, 0], 90: [0, -1], 180: [1, 0], 270: [0, 1] };
  for (const part of parts) {
    const measured = geometryParts.get(part.id);
    if (!measured) throw Error(`几何阶段缺少器件 ${part.id}`);
    for (const pin of measured.pins || []) {
      if (!pin.net || /^(?:NC|DNC\d*)$/i.test(pin.net)) continue;
      if (!Array.isArray(pin.sheetAt) || pin.sheetAt.length !== 2) throw Error(`无法读取 ${part.id}.${pin.num} 的真实引脚坐标`);
      const rotation = ((Math.round(Number(pin.rotation || 0)) % 360) + 360) % 360;
      // Native library pin rotation points outwards, opposite to inline recipe pins.
      const dir = direction[part.ic ? (rotation + 180) % 360 : rotation];
      if (!dir) throw Error(`${part.id}.${pin.num} 引脚方向不支持`);
      const [x, y] = pin.sheetAt.map(Number);
      const tip = [x, y];
      const stub = [x + dir[0] * 20, y + dir[1] * 20];
      wires.push({ net: pin.net, points: [tip, stub], label: false });
      const style = design.powers?.[pin.net];
      const powerKind = style === "up" || style === "down"
        ? style
        : /(?:GND|VSS|0V)$/i.test(pin.net)
          ? "down"
          : /^(?:\+|[0-9]+V[0-9]*$|3V3$|5V$|VCC|VDD|VBUS|VIN)/i.test(pin.net)
            ? "up"
            : null;
      if (powerKind) flags.push({ net: pin.net, at: stub, kind: powerKind });
      else ports.push({ net: pin.net, at: stub, kind: "BI" });
      if (!pointByNet.has(pin.net)) pointByNet.set(pin.net, []);
      pointByNet.get(pin.net).push(stub);
    }
  }
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ref of block.parts) {
      const measured = geometryParts.get(ref);
      const [px, py] = place[ref];
      const bbox = measured?.bbox || { x1: -40, y1: -40, x2: 40, y2: 40 };
      minX = Math.min(minX, px + Number(bbox.x1));
      minY = Math.min(minY, py + Number(bbox.y1));
      maxX = Math.max(maxX, px + Number(bbox.x2));
      maxY = Math.max(maxY, py + Number(bbox.y2));
    }
    blockFrames[String(index + 1)] = [minX - 50, minY - 45, maxX + 50, maxY + 55];
  }
  return { place, wires, flags, ports, frames: blockFrames };
}

function validateRouteResponse(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("布线响应必须是 JSON 对象");
  const unknown = Object.keys(raw).filter((key) => key !== "pcb");
  if (unknown.length) throw Error("布线响应含未允许字段：" + unknown.join("、"));
  const pcb = raw.pcb;
  if (!pcb || typeof pcb !== "object" || Array.isArray(pcb)) throw Error("布线响应缺少 pcb");
  const allowed = new Set(["tracks", "vias"]);
  const extra = Object.keys(pcb).filter((key) => !allowed.has(key));
  if (extra.length) throw Error("布线响应含未允许 PCB 字段：" + extra.join("、"));
  const tracks = Array.isArray(pcb.tracks) ? pcb.tracks : [];
  const vias = Array.isArray(pcb.vias) ? pcb.vias : [];
  if (tracks.length > 2000 || vias.length > 500) throw Error("布线元素过多，请简化设计");
  for (const track of tracks) {
    if (!track || typeof track !== "object" || typeof track.net !== "string" || !Array.isArray(track.points) || track.points.length < 2) {
      throw Error("存在格式无效的 copper track");
    }
    if (!Array.isArray(track.points[0]) || track.points.some((point) => !Array.isArray(point) || point.length !== 2 || point.some((value) => !Number.isFinite(Number(value))))) {
      throw Error(`网络 ${track.net} 的铜线坐标无效`);
    }
  }
  return { tracks, vias };
}

function responseText(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => (typeof item === "string" ? item : item?.text || item?.content || ""))
      .join("");
  }
  return "";
}

async function completeWithModel(cfg, messages, signal) {
  const response = await chat(
    cfg,
    { messages, stream: false },
    AbortSignal.any([signal, AbortSignal.timeout(240000)]),
  );
  const payload = await response.json();
  return responseText(payload);
}

function reportSummary(report) {
  const parts = Array.isArray(report?.bom) ? report.bom.length : 0;
  const nets = Array.isArray(report?.netcheck?.nets) ? report.netcheck.nets.length : undefined;
  return {
    parts,
    components: (report?.bom || []).map((item) => ({
      ref: item.ref,
      value: item.value || "",
      device: item.device || "",
      footprint: item.footprint || "",
    })),
    ...(nets === undefined ? {} : { nets }),
    schematic: report?.schematic,
    board: report?.pcb?.board,
    routed: report?.pcb?.mode === "routed",
    tracks: Number(report?.pcb?.tracks || 0),
    vias: Number(report?.pcb?.vias || 0),
    gates: {
      format: (report?.validate?.errors?.length || 0) === 0,
      erc: (report?.erc?.errors?.length || 0) === 0,
      intent: !report?.intent || (report.intent.errors?.length || 0) === 0,
      layout: (report?.lint?.errors || 0) === 0,
      drc: !report?.drc || (report.drc.errors || 0) === 0,
      designAudit: report?.audit?.ok === true,
      schematicPcbNetlist: report?.netcheck?.match === true,
    },
    audit: {
      lintScore: report?.lint?.score,
      drcScore: report?.drc?.score,
    },
  };
}

export class WishService {
  constructor({
    root,
    nodeExecutable = process.execPath,
    editor = {},
    complete = completeWithModel,
    onProjectOpened,
    notify,
    now = Date.now,
    createId = randomUUID,
  }) {
    if (!root) throw Error("WishService 缺少项目目录");
    this.root = resolve(root);
    this.nodeExecutable = nodeExecutable;
    this.editor = editor;
    this.complete = complete;
    this.onProjectOpened = onProjectOpened;
    this.notify = notify || (() => {});
    this.now = now;
    this.createId = createId;
    this.pending = new Set();
    this.lastState = null;
    this.recipes = null;
    this.cleanupPublishedDrafts();
  }

  cleanupPublishedDrafts() {
    let entries = [];
    try {
      entries = readdirSync(this.root, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.endsWith(".eprj3")) continue;
      const directory = join(this.root, entry.name);
      try {
        const markerPath = join(directory, MARKER);
        const marker = JSON.parse(readFileSync(markerPath, "utf8"));
        if (marker?.version === 1 && marker?.state === "published") {
          let complete = true;
          for (const child of readdirSync(directory)) {
            if (child === MARKER) continue;
            try {
              rmSync(join(directory, child), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
            } catch {
              complete = false;
            }
          }
          if (complete) {
            rmSync(markerPath, { force: true });
            rmdirSync(directory);
          }
        }
      } catch {}
    }
  }

  skillScript(name) {
    const skill = inspectSkill("easyeda-eprj3-skill", "SKILL.md").skill;
    const root = skillsDirectory();
    const script = resolve(root, skill.id, "scripts", name);
    if (!isSafeRelative(join(root, skill.id, "scripts"), script) || !existsSync(script)) {
      throw Error("官方生成器脚本不可用：" + name);
    }
    return script;
  }

  async runOfficialScript(name, args, signal) {
    let stdout = "";
    let stderr = "";
    try {
      const result = await execFileAsync(this.nodeExecutable, [this.skillScript(name), ...args], {
        cwd: resolve(this.root, ".."),
        windowsHide: true,
        timeout: 300000,
        maxBuffer: 4 * 1024 * 1024,
        signal,
        env: {
          ...process.env,
          NO_COLOR: "1",
          ...(this.editor.executable ? { LCEDA_PRO_CLI: this.editor.executable() } : {}),
        },
      });
      stdout = String(result.stdout || "");
      stderr = String(result.stderr || "");
    } catch (error) {
      stdout = String(error?.stdout || "");
      stderr = String(error?.stderr || "");
      const code = error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "输出过大" : error?.code;
      const detail = cleanText([stderr, stdout].filter(Boolean).join("\n")).slice(-4000);
      const message = error?.killed
        ? "官方 Skill 执行超时或已取消"
        : detail || messageOf(error);
      throw errorWithCode("MM_SKILL_EXECUTION_FAILED", `${message}${code ? `（${code}）` : ""}`);
    }
    return { stdout, stderr };
  }

  async recipeCatalog(signal) {
    if (this.recipes) return this.recipes;
    const { stdout } = await this.runOfficialScript("recipe.js", ["list", "--json"], signal);
    const rows = JSON.parse(stdout);
    if (!Array.isArray(rows) || !rows.length) throw Error("官方 recipe 目录为空");
    this.recipes = rows.map(row=>row.name==="divider"
      ? {...row,params:{...row.params,upperR:"10k",lowerR:"10k"}} : row);
    return this.recipes;
  }

  async prepareRecipeDesign(plan, attemptRoot, projectName, signal) {
    mkdirSync(attemptRoot, { recursive: true });
    const target = join(attemptRoot, "recipe-empty.json");
    const resolvedPath = join(attemptRoot, "recipe-resolved.json");
    writeFileSync(target, "{}", "utf8");
    const args = ["apply", plan.recipe, "--to", target, "--out", resolvedPath, "--json"];
    if (plan.recipe !== "divider" && Object.keys(plan.set).length) args.push("--set", Object.entries(plan.set).map(([key, value]) => `${key}=${value}`).join(","));
    if (Object.keys(plan.net).length) args.push("--net", Object.entries(plan.net).map(([from, to]) => `${from}=${to}`).join(","));
    await this.runOfficialScript("recipe.js", args, signal);
    let resolved;
    try {
      resolved = JSON.parse(readFileSync(resolvedPath, "utf8"));
    } catch {
      throw Error("官方 recipe.js 未生成有效设计数据");
    }
    if (plan.recipe === "divider") {
      for (const [ref,key] of [["R1","upperR"],["R2","lowerR"]]) {
        const part=resolved.parts.find(p=>p.id===ref && p.symbol==="RES");
        if (!part) throw Error("分压配方缺少电阻 "+ref);
        if (plan.set[key]!==undefined) {
          const value=plan.set[key].replace(/(?:Ω|ohm)$/i,"").replace(/K$/,"k");
          if (!/^\d+(?:\.\d+)?[kM]?$/.test(value) || !(parseFloat(value)>0))
            throw Error("请使用标准阻值，例如 10k");
          part.value=value;
        }
      }
      const point=resolved.parts.find(p=>p.id==="TP1");
      if (point && resolved.parts.find(p=>p.id==="R1").value!==resolved.parts.find(p=>p.id==="R2").value)
        point.name=point.value="DIV_OUT";
    }
    checkReferenceCircuit(plan.recipe, resolved.parts);
    resolved.name = projectName;
    resolved.board = { ...plan.board };
    const partIds = (resolved.parts || []).map((part) => part.id);
    if (partIds.length !== Object.keys(plan.pcb.place).length || partIds.some((id) => !plan.pcb.place[id])) {
      throw Error("官方 recipe 解析后的器件与规划阶段不一致");
    }
    const blocks = (resolved.blocks || []).filter((block) => Array.isArray(block.parts) && block.parts.length);
    const assigned = new Set(blocks.flatMap((block) => block.parts));
    const leftovers = partIds.filter((id) => !assigned.has(id));
    if (leftovers.length) resolved.blocks = [...blocks, { title: "CIRCUIT", parts: leftovers }];
    const skeleton = {
      ...resolved,
      sch: {},
      pcb: { ...(resolved.pcb && typeof resolved.pcb === "object" ? resolved.pcb : {}), mode: "routed", place: plan.pcb.place },
    };
    const initialPlace = {};
    const layoutBlocks = resolved.blocks || [];
    let cursorY = 650;
    for (const block of layoutBlocks) {
      const rows = Math.ceil(block.parts.length / 4);
      block.parts.forEach((ref, index) => {
        initialPlace[ref] = [160 + (index % 4) * 230, cursorY - Math.floor(index / 4) * 220, 0];
      });
      cursorY -= rows * 220 + 40;
    }
    skeleton.sch = { place: initialPlace };
    const skeletonPath = join(attemptRoot, "skeleton.json");
    writeFileSync(skeletonPath, JSON.stringify(skeleton, null, 2), "utf8");
    const { stdout } = await this.runOfficialScript(
      "build.js",
      ["--design", skeletonPath, "--dir", join(attemptRoot, "geometry-only"), "--geometry"],
      signal,
    );
    let geometry;
    try {
      geometry = JSON.parse(stdout);
    } catch {
      throw Error("官方 build.js --geometry 未返回有效几何");
    }
    skeleton.sch = canonicalSchematic(resolved, geometry);
    return { skeleton, geometry };
  }

  publish(state) {
    this.lastState = { ...state, updatedAt: this.now() };
    try {
      this.notify(this.lastState);
    } catch {}
  }

  async createDraft(rawName, beforeOpen) {
    const name = validateProjectName(rawName);
    mkdirSync(this.root, { recursive: true });
    const id = this.createId();
    const shortId = id.replace(/[^a-f0-9]/gi, "").slice(0, 10) || randomUUID().slice(0, 10);
    const path = join(this.root, `wish-${shortId}.eprj3`);
    if (existsSync(path)) throw Error("工程草稿标识冲突，请重试");
    await this.runOfficialScript(
      "init.js",
      ["--dir", path, "--name", name, "--schematic", "Schematic1", "--sheet", "P1", "--pcb", "PCB1", "--board-w", "1200", "--board-h", "800"],
      AbortSignal.timeout(45000),
    );
    const marker = { version: 1, state: "draft", id, name, createdAt: this.now() };
    writeFileSync(join(path, MARKER), JSON.stringify(marker, null, 2), "utf8");
    let opened;
    try {
      if (typeof this.editor.openProject !== "function") throw Error("嘉立创编辑器打开入口不可用");
      beforeOpen?.();
      opened = await this.editor.openProject(path);
    } catch (error) {
      rmSync(path, { recursive: true, force: true });
      throw Error("工程草稿已创建，但嘉立创 EDA 未能打开：" + messageOf(error));
    }
    this.onProjectOpened?.({ path, name, draft: true });
    return {
      ...(opened || {}),
      name,
      path,
      workspacePath: path,
      draft: true,
      draftId: id,
    };
  }

  draftForCurrentProject() {
    const currentPath = cleanText(this.editor.currentPath?.());
    if (!currentPath) throw Error("请先点击“新建嘉立创工程”，创建本地工程草稿后再许愿");
    const absolute = resolve(currentPath);
    if (!isSafeRelative(this.root, absolute)) {
      throw Error("许愿生成只写入 MakerMind 新建的本地工程草稿，不会覆盖已有或在线工程");
    }
    const markerPath = join(absolute, MARKER);
    if (!existsSync(markerPath)) {
      throw Error("当前工程不是新建的空白草稿。许愿生成不会覆盖已经存在的工程");
    }
    let marker;
    try {
      marker = JSON.parse(readFileSync(markerPath, "utf8"));
    } catch {
      throw Error("工程草稿标记损坏，请重新创建工程");
    }
    let markerName = "";
    try {
      markerName = validateProjectName(marker?.name);
    } catch {
      throw Error("工程草稿名称无效，请重新创建工程");
    }
    if (marker?.version !== 1 || marker?.state !== "draft" || !markerName) {
      throw Error("工程草稿状态无效，请重新创建工程");
    }
    return { path: absolute, marker: { ...marker, name: markerName } };
  }

  async prepareOnlineWish(cfg, rawWish, projectName, { invoke, signal = AbortSignal.timeout(300000), onProgress = () => {} } = {}) {
    const wish = cleanText(rawWish);
    if (!wish) throw Error("请描述想生成的电路或产品需求");
    if (wish.length > MAX_WISH_LENGTH) throw Error("许愿描述过长，请控制在 4000 字以内");
    signal.throwIfAborted();
    const stageRoot = join(this.root, ".staging", this.createId());
    try {
      const result = await this.planRecipe(cfg, wish, projectName, stageRoot, signal, onProgress);
      if (!invoke) return result;
      onProgress({ stage: "matching", projectName, message: "正在核对在线器件规格和封装" });
      const preview = await previewOnlineParts(result.prepared.skeleton.parts, invoke, signal);
      return { ...result, preview };
    } finally {
      rmSync(stageRoot, { recursive: true, force: true });
    }
  }

  async planRecipe(cfg, wish, projectName, stageRoot, signal, publish) {
    const catalog = await this.recipeCatalog(signal);
    const planMessages = [
      { role: "system", content: recipePlanPrompt(projectName, catalog) },
      { role: "user", content: `我的许愿：${wish}` },
    ];
    let plan;
    let prepared;
    let planAttempts = 0;
    for (let attempt = 1; attempt <= 3; attempt++) {
      planAttempts = attempt;
      publish({
        stage: "authoring",
        projectName: projectName,
        attempt,
        message: attempt === 1 ? "模型正在从官方标准电路块中选择方案" : `模型正在修正电路块选择（第 ${attempt} 次）`,
      });
      let reply = "";
      try {
        reply = await this.complete(cfg, planMessages, signal);
        const raw = parseModelJson(reply);
        plan = validateRecipePlan(raw, catalog);
        prepared = await this.prepareRecipeDesign(
          plan,
          join(stageRoot, `plan-${attempt}`),
          projectName,
          signal,
        );
        const proposal = recommendBench(plan.recipe, prepared.skeleton.parts, wish, raw.inputVoltage);
        if (proposal) plan.proposal = proposal;
        break;
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        if (error?.status || error?.code === "ABORT_ERR") throw error;
        if (error?.name === "TimeoutError" || error?.message === "fetch failed" ||
            /^(ECONN|ENET|EAI_|ENOTFOUND|UND_ERR_)/.test(error?.cause?.code || error?.code || ""))
          throw Error("无法连接云端模型，请检查网络和模型服务后重试。需求已保留。", { cause: error });
        const canRepair =
          attempt < 3 &&
          !signal.aborted &&
          error?.code !== "MM_MODEL_REFUSED" &&
          error?.code !== "ABORT_ERR";
        if (!canRepair) throw error;
        const feedback = messageOf(error).replaceAll(stageRoot, "<临时目录>");
        publish({
          stage: "repairing",
          projectName: projectName,
          attempt,
          message: `电路块方案不通过，正在修正：${feedback}`,
        });
        planMessages.push(
          { role: "assistant", content: String(reply || "").slice(0, 60000) },
          {
            role: "user",
            content: `MakerMind 本地用官方 recipe.js 物化该方案时未通过：${feedback}\n请重新选择单个可用官方 recipe，并只输出修正后的方案 JSON。`,
          },
        );
      }
    }
    if (!plan || !prepared) throw Error("模型未选出可用的官方标准电路块");
    signal.throwIfAborted();
    return { plan, prepared, planAttempts };
  }

  async generate(cfg, rawWish, { signal = AbortSignal.timeout(300000), onProgress } = {}) {
    const publish = state => onProgress ? onProgress(state) : this.publish(state);
    const wish = cleanText(rawWish);
    if (!wish) throw Error("请描述想生成的电路或产品需求");
    if (wish.length > MAX_WISH_LENGTH) throw Error("许愿描述过长，请控制在 4000 字以内");
    const draft = this.draftForCurrentProject();
    if (this.pending.has(draft.path)) throw Error("当前工程正在生成，请等待本次生成结束");
    this.pending.add(draft.path);
    const transaction = this.createId();
    const stageRoot = join(this.root, ".staging", transaction);
    let stagingProject = "";
    try {
      const { plan, prepared, planAttempts } = await this.planRecipe(
        cfg, wish, draft.marker.name, stageRoot, signal, publish,
      );

      publish({stage:"building",projectName:draft.marker.name,attempt:1,
        message:"按官方焊盘位置比较布局、布线、地铜和修复候选"});
      const pcbLoop=await runRecipePcb({design:prepared.skeleton,geometry:prepared.geometry,
        checkpointDir:join(this.root,".pcb-loop",transaction),signal,lockedRefs:[]});
      const explicit=requireExplicitRoute(pcbLoop);
      prepared.skeleton=pcbLoop.selected.design;
      prepared.geometry=pcbLoop.selected.geometry;
      const routeMessages = [
        { role: "system", content: routePrompt(wish, prepared.skeleton, prepared.geometry) },
        { role: "user", content: "请只依据上面的真实焊盘坐标输出 PCB tracks/vias JSON。" },
      ];
      let summary;
      let routeAttempts = 0;
      let lastReply = "";
      for (let attempt = 1; attempt <= 3; attempt++) {
        routeAttempts = attempt;
        const attemptRoot = join(stageRoot, `route-${attempt}`);
        const designPath = join(attemptRoot, "design.json");
        const projectPath = join(attemptRoot, "project.eprj3");
        const reportPath = join(attemptRoot, "build-report.json");
        publish({
          stage: "building",
          projectName: draft.marker.name,
          attempt,
          message: attempt === 1
            ? `官方 ${plan.recipe} 拓扑已生成，正在复核 MakerMind 独立布线候选`
            : `模型正在按 DRC/网表反馈修正 PCB 布线（第 ${attempt} 次）`,
        });
        try {
          lastReply = attempt===1?JSON.stringify({pcb:explicit}):await this.complete(cfg, routeMessages, signal);
          const route = validateRouteResponse(parseModelJson(lastReply));
          const design = validateWishDesign({
            ...prepared.skeleton,
            sch: prepared.skeleton.sch,
            pcb: { ...prepared.skeleton.pcb, ...route },
          }, draft.marker.name);
          publish({stage:"building",projectName:draft.marker.name,attempt,message:"正在独立复评 PCB 视图、网表与工程约束"});
          await reviewRecipeRoute(pcbLoop,design,prepared.geometry,{cfg,requirements:wish,signal,
            recipe:plan.recipe,cacheDir:join(this.root,".pcb-loop","review-cache")});
          mkdirSync(attemptRoot, { recursive: true });
          writeFileSync(designPath, JSON.stringify(design, null, 2), "utf8");
          const layoutScore=await scoreLayout(design,prepared.geometry,attemptRoot,signal,undefined,
            {locked:prepared.skeleton.pcb.place});
          const assessment=layoutScore.evaluation;
          if(assessment?.blockers.length){
            throw Error("铺铜前检查未通过："+[assessment.feedback,...(layoutScore.quality?.blockers??[]),
              assessment.checks.locks===false?"器件锁定位置已变化":""].filter(Boolean).join("；"));
          }
          await this.runOfficialScript(
            "build.js",
            ["--design", designPath, "--dir", projectPath, "--report", reportPath, "--quiet"],
            signal,
          );
          if (!existsSync(reportPath) || !existsSync(projectPath)) {
            throw Error("官方 Skill 未返回完整构建结果");
          }
          let report;
          try {
            report = JSON.parse(readFileSync(reportPath, "utf8"));
          } catch {
            throw Error("官方 Skill 构建报告无效");
          }
          const candidateSummary = reportSummary(report);
          if (
            !candidateSummary.routed ||
            !candidateSummary.gates.format ||
            !candidateSummary.gates.erc ||
            !candidateSummary.gates.intent ||
            !candidateSummary.gates.layout ||
            !candidateSummary.gates.drc ||
            !candidateSummary.gates.designAudit ||
            !candidateSummary.gates.schematicPcbNetlist
          ) {
            throw Error("构建结果未通过完整的原理图、PCB 或门禁校验");
          }
          const displayUpdates = design.parts
            .filter((part) => {
              const symbol = typeof part.symbol === "string" ? part.symbol : part.symbol?.name;
              return ["RES", "CAP", "IND", "DIODE", "LED"].includes(symbol) && cleanText(part.value);
            })
            .map((part) => ({ ref: part.id, value: cleanText(part.value) }));
          let valueReadback = [];
          if (displayUpdates.length && typeof this.editor.standardizeValues === "function") {
            const sheet = design.sheet && typeof design.sheet === "object" ? design.sheet : {};
            const schematicName = cleanText(design.schematic || sheet.schematic || "Schematic1");
            const pageName = cleanText(design.sheetName || sheet.name || sheet.title || design.sheet || "P1");
            let standardized;
            try {
              standardized = await this.editor.standardizeValues(projectPath, {
                schematicName,
                pageName,
                updates: displayUpdates,
              });
            } catch (error) {
              throw Error("器件值显示标准化失败：" + messageOf(error));
            }
            valueReadback = Array.isArray(standardized?.values) ? standardized.values : [];
            for (const expected of displayUpdates) {
              if (!valueReadback.some((item) => item.ref === expected.ref && item.value === expected.value)) {
                throw Error(`器件 ${expected.ref} 的原理图值未能回读为 ${expected.value}`);
              }
            }
          }
          await this.runOfficialScript("validate.js", ["--dir", projectPath], signal).catch(() => {
            throw Error("生成工程的独立结构校验未通过");
          });
          stagingProject = projectPath;
          summary = {
            ...candidateSummary,
            pcbLoop:{...pcbLoop.info,selected:attempt===1},
            layoutScore,
            attempts: planAttempts + routeAttempts,
            planAttempts,
            routeAttempts,
            recipe: plan.recipe,
            recipeParams: plan.set,
            netRenames: plan.net,
            schematicStyle: "module-box-net-fanout",
            valueReadback,
            layers: design.board.layers,
            powers: Object.keys(design.powers || {}),
          };
          break;
        } catch (error) {
          const canRepair =
            attempt < 3 &&
            error?.code !== "MM_REVIEW_PENDING" &&
            !signal.aborted &&
            error?.code !== "MM_MODEL_REFUSED" &&
            error?.code !== "ABORT_ERR";
          if (!canRepair) throw error;
          const safeFeedback = messageOf(error).replaceAll(attemptRoot, "<临时目录>");
          publish({
            stage: "repairing",
            projectName: draft.marker.name,
            attempt,
            message: `PCB 布线未通过校验，正在让模型修正：${safeFeedback}`,
          });
          routeMessages.push(
            { role: "assistant", content: String(lastReply || "").slice(0, 100000) },
            {
              role: "user",
              content: `MakerMind 本地 PCB 检查未通过：${safeFeedback}\n请根据真实焊盘坐标和错误修正 tracks/vias。只输出修正后的 PCB tracks/vias JSON，不要修改官方原理图、recipe、器件或板框。`,
            },
          );
        }
      }
      if (!stagingProject || !summary) throw Error("模型未能在官方 recipe 拓扑上完成通过校验的 PCB 布线");

      signal.throwIfAborted();
      publish({ stage: "switching", projectName: draft.marker.name, message: "正在发布已验证工程并打开新会话" });
      const draftId = String(draft.marker.id || transaction).replace(/[^a-f0-9]/gi, "").slice(0, 10) || transaction.slice(0, 8);
      const finalPath = join(this.root, `wish-${draftId}-${transaction.slice(0, 8)}.eprj3`);
      if (existsSync(finalPath)) throw Error("已验证工程的目标路径已存在，请重试");
      try {
        await publishVerifiedProject(stagingProject, finalPath, signal);
      } catch (error) {
        if (["EBUSY", "EPERM", "EACCES"].includes(error?.code)) {
          throw Error("官方校验已通过，但新工程暂时无法发布。请稍后重试，草稿未被改动");
        }
        throw error;
      }
      try {
        writeFileSync(
          join(draft.path, MARKER),
          JSON.stringify({ ...draft.marker, state: "published", publishedPath: finalPath, publishedAt: this.now() }, null, 2),
          "utf8",
        );
      } catch {}
      let opened;
      if (resolve(this.editor.currentPath?.() || ".") === draft.path) {
        try { opened = await this.editor.openProject(finalPath); } catch { /* retain verified output */ }
      }
      if (opened) this.onProjectOpened?.({ path: finalPath, previousPath: draft.path, name: draft.marker.name, draft: false });
      const oldSessions = new Set();
      if (typeof this.editor.sessionIdsForPath === "function") {
        try {
          for (const id of await this.editor.sessionIdsForPath(draft.path)) {
            if (cleanText(id)) oldSessions.add(cleanText(id));
          }
        } catch {}
      }
      if (typeof this.editor.closeSession === "function") {
        if (opened) for (const id of oldSessions) await Promise.resolve().then(() => this.editor.closeSession(id)).catch(() => {});
      }
      const result = {
        status: "generated",
        projectName: draft.marker.name,
        path: finalPath, uuid: opened?.uuid || "",
        message: opened ? "官方 Skill 已生成并校验新的本地嘉立创工程，已在嘉立创 EDA 中重新打开。" : "已生成本地工程，请点击打开工程。",
        summary,
      };
      publish({ ...result, stage: "generated" });
      return result;
    } catch (error) {
      publish({
        stage: "failed",
        projectName: draft.marker.name,
        message: messageOf(error),
      });
      throw error;
    } finally {
      this.pending.delete(draft.path);
      try { rmSync(stageRoot, { recursive: true, force: true }); } catch {}
    }
  }
}

export function wishFileDigest(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

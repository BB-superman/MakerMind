import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { chat } from "./model.mjs";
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
  const hashes = [skill.sha256, layout.sha256, build.sha256];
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
  ].join("\n");
  return cachedGuide;
}

function systemPrompt(projectName) {
  return `${authoringGuide()}

=== MakerMind 本次执行的固定边界 ===
1. 你只负责把用户的许愿写成一份完整、可构建的 design.json；MakerMind 随后用上述官方 build.js 原样构建、校验和回读。你不能声称已经创建或验证成功。
2. 只输出一个 JSON 对象，不要 Markdown 代码块、解释、命令或 JavaScript。对象必须直接满足 docs/build.md 与 docs/ai-layout.md。
3. 必须同时生成原理图和已布线 PCB：board.width、board.height、sch.place、sch.wires、pcb.place、pcb.tracks 都要由你明确给出。pcb.mode 使用 routed；不要 placed-only。所有非 NC 引脚必须落到导线端点，铜线必须落在对应焊盘并连通。
4. 优先用 Skill 的安全预设符号和封装。真实多脚 IC 使用 ic + 已核实的引脚映射或 lcsc 编号，让嘉立创客户端解析官方库；无法确认芯片引脚或封装时，使用通用无源/连接器电路并说明限制，禁止凭记忆编造芯片引脚。
5. 不编造供货、价格、认证或实测结论。设计名称由本地工程名统一写入；不要生成 shell 命令、脚本路径、网络地址或要求执行任意代码的字段。
6. 若需求无法在以上约束内完成，输出 {"error":"可理解的原因和需要补充的信息"}，不要伪造成功。
当前 MakerMind 工程名：${JSON.stringify(projectName)}
`;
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

  publish(state) {
    this.lastState = { ...state, updatedAt: this.now() };
    try {
      this.notify(this.lastState);
    } catch {}
  }

  async createDraft(rawName) {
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

  async generate(cfg, rawWish, { signal = AbortSignal.timeout(300000) } = {}) {
    const wish = cleanText(rawWish);
    if (!wish) throw Error("请描述想生成的电路或产品需求");
    if (wish.length > MAX_WISH_LENGTH) throw Error("许愿描述过长，请控制在 4000 字以内");
    const draft = this.draftForCurrentProject();
    if (this.pending.has(draft.path)) throw Error("当前工程正在生成，请等待本次生成结束");
    this.pending.add(draft.path);
    const transaction = this.createId();
    const stageRoot = join(this.root, ".staging", transaction);
    let stagingProject = "";
    let backup = "";
    try {
      const messages = [
        { role: "system", content: systemPrompt(draft.marker.name) },
        { role: "user", content: `我的许愿：${wish}` },
      ];
      let summary;
      let attempts = 0;
      let lastReply = "";
      for (let attempt = 1; attempt <= 3; attempt++) {
        attempts = attempt;
        const attemptRoot = join(stageRoot, `attempt-${attempt}`);
        const designPath = join(attemptRoot, "design.json");
        const projectPath = join(attemptRoot, "project.eprj3");
        const reportPath = join(attemptRoot, "build-report.json");
        this.publish({
          stage: "authoring",
          projectName: draft.marker.name,
          attempt,
          message: attempt === 1 ? "模型正在按官方 Skill 编写电路和 PCB" : `模型正在按校验反馈修正方案（第 ${attempt} 次）`,
        });
        try {
          lastReply = await this.complete(cfg, messages, signal);
          const design = validateWishDesign(parseModelJson(lastReply), draft.marker.name);
          mkdirSync(attemptRoot, { recursive: true });
          writeFileSync(designPath, JSON.stringify(design, null, 2), "utf8");
          this.publish({
            stage: "building",
            projectName: draft.marker.name,
            attempt,
            message: "官方 Skill 正在生成并检查工程",
          });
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
          await this.runOfficialScript("validate.js", ["--dir", projectPath], signal).catch(() => {
            throw Error("生成工程的独立结构校验未通过");
          });
          stagingProject = projectPath;
          summary = { ...candidateSummary, attempts };
          break;
        } catch (error) {
          const canRepair =
            attempt < 3 &&
            !signal.aborted &&
            error?.code !== "MM_MODEL_REFUSED" &&
            error?.code !== "ABORT_ERR";
          if (!canRepair) throw error;
          const safeFeedback = messageOf(error).replaceAll(attemptRoot, "<临时目录>");
          this.publish({
            stage: "repairing",
            projectName: draft.marker.name,
            attempt,
            message: `方案未通过校验，正在让模型修正：${safeFeedback}`,
          });
          messages.push(
            { role: "assistant", content: String(lastReply || "").slice(0, 100000) },
            {
              role: "user",
              content: `MakerMind 本地运行官方 easyeda-eprj3 Skill 后未通过：${safeFeedback}\n请根据真实错误修正整份方案。只输出修正后的完整 design.json 对象，不要解释或 Markdown。`,
            },
          );
        }
      }
      if (!stagingProject || !summary) throw Error("模型未能生成通过校验的 design.json");

      this.publish({ stage: "switching", projectName: draft.marker.name, message: "正在关闭草稿并打开已验证工程" });
      const draftSession = cleanText(this.editor.sessionId?.());
      if (draftSession && typeof this.editor.closeSession === "function") {
        await this.editor.closeSession(draftSession);
      }
      backup = join(this.root, `.replaced-${transaction}`);
      renameSync(draft.path, backup);
      try {
        renameSync(stagingProject, draft.path);
      } catch (error) {
        if (!existsSync(draft.path) && existsSync(backup)) renameSync(backup, draft.path);
        throw error;
      }
      rmSync(backup, { recursive: true, force: true });
      backup = "";
      const opened = await this.editor.openProject(draft.path);
      this.onProjectOpened?.({ path: draft.path, name: draft.marker.name, draft: false });
      const result = {
        status: "generated",
        projectName: draft.marker.name,
        message: "官方 Skill 已生成并校验本地嘉立创工程，已在嘉立创 EDA 中重新打开。",
        summary,
      };
      this.publish({ ...result, stage: "generated" });
      return result;
    } catch (error) {
      if (backup && !existsSync(draft.path) && existsSync(backup)) {
        try { renameSync(backup, draft.path); } catch {}
      }
      this.publish({
        stage: "failed",
        projectName: draft.marker.name,
        message: messageOf(error),
      });
      throw error;
    } finally {
      this.pending.delete(draft.path);
      try { rmSync(stageRoot, { recursive: true, force: true }); } catch {}
      if (backup) {
        try { rmSync(backup, { recursive: true, force: true }); } catch {}
      }
    }
  }
}

export function wishFileDigest(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

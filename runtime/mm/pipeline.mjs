import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { REVIEW_RULE_IDS, analyzeProjectGraph, normalizeProjectGraph } from "./review.mjs";

const RULE_IDS = new Set(REVIEW_RULE_IDS);
const SEVERITIES = new Set(["error", "warning", "info"]);
const ISSUE_STATUSES = new Set([
  "open",
  "fixed",
  "false-positive",
  "waived",
  "accepted-risk",
]);
export const SIGNOFF_ITEMS = Object.freeze([
  { id: "reviewed", label: "已复核工程体检结果", required: true },
  { id: "bom-evidence", label: "已复核 BOM 与证据未知项", required: true },
  { id: "release-scope", label: "已确认发布范围与排除项", required: true },
]);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function cleanText(value, max = 300) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

async function atomicWrite(path, content) {
  await mkdir(resolve(path, ".."), { recursive: true });
  await writeFile(path + ".tmp", content);
  await rename(path + ".tmp", path);
}

function hashBuffer(value) {
  return createHash("sha256").update(value).digest("hex");
}

function defaultRules() {
  return Object.fromEntries(REVIEW_RULE_IDS.map((ruleId) => [ruleId, { enabled: true, severity: null }]));
}

function normalizeProfileRules(rawRules) {
  if (!rawRules || typeof rawRules !== "object" || Array.isArray(rawRules)) {
    throw Error("规则配置格式无效");
  }
  const rules = {};
  for (const [ruleId, value] of Object.entries(rawRules)) {
    if (!RULE_IDS.has(ruleId)) throw Error(`未知规则：${ruleId}`);
    if (typeof value === "boolean") {
      rules[ruleId] = { enabled: value, severity: null };
      continue;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw Error(`规则配置无效：${ruleId}`);
    }
    const keys = Object.keys(value);
    if (keys.some((key) => !["enabled", "severity"].includes(key))) {
      throw Error(`规则配置包含未允许字段：${ruleId}`);
    }
    rules[ruleId] = {
      enabled: value.enabled !== false,
      severity: value.severity === null || value.severity === undefined
        ? null
        : SEVERITIES.has(value.severity)
          ? value.severity
          : (() => {
              throw Error(`规则严重级别无效：${ruleId}`);
            })(),
    };
  }
  return { ...defaultRules(), ...rules };
}

export function applyRuleProfile(report, profile) {
  const overrides = profile?.rules || {};
  const findings = [];
  for (const finding of report.findings || []) {
    const rule = overrides[finding.ruleId] || { enabled: true, severity: null };
    if (rule.enabled === false) continue;
    findings.push({
      ...finding,
      severity: rule.severity || finding.severity,
      profileSeverityOverride: rule.severity && rule.severity !== finding.severity
        ? rule.severity
        : undefined,
    });
  }
  const counts = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] = (counts[finding.severity] || 0) + 1;
  const status = counts.error > 0 ? "failed" : counts.warning > 0 ? "passed_with_warnings" : "passed";
  return {
    ...report,
    profile: {
      id: profile.id,
      name: profile.name,
    },
    findings: findings.sort((left, right) => {
      const order = { error: 0, warning: 1, info: 2 };
      return order[left.severity] - order[right.severity] || left.ruleId.localeCompare(right.ruleId);
    }),
    summary: {
      status,
      passed: status === "passed",
      errors: counts.error,
      warnings: counts.warning,
      info: counts.info,
      total: findings.length,
    },
  };
}

export class RuleProfileStore {
  constructor({ directory, now = Date.now }) {
    this.directory = resolve(directory);
    this.now = now;
    this.profiles = new Map();
    this.loaded = false;
  }

  file() {
    return join(this.directory, "profiles.json");
  }

  async init() {
    if (this.loaded) return;
    await mkdir(this.directory, { recursive: true });
    try {
      const raw = JSON.parse(await readFile(this.file(), "utf8"));
      for (const profile of Array.isArray(raw?.profiles) ? raw.profiles : []) {
        if (profile?.id && profile?.rules) this.profiles.set(profile.id, profile);
      }
    } catch {}
    if (!this.profiles.has("default")) {
      const timestamp = this.now();
      this.profiles.set("default", {
        id: "default",
        name: "默认工程审查",
        builtin: true,
        rules: defaultRules(),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await this.persist();
    }
    this.loaded = true;
  }

  async persist() {
    await atomicWrite(
      this.file(),
      JSON.stringify({ schemaVersion: 1, profiles: [...this.profiles.values()] }, null, 2),
    );
  }

  async list() {
    await this.init();
    return [...this.profiles.values()]
      .sort((left, right) => Boolean(right.builtin) - Boolean(left.builtin) || left.name.localeCompare(right.name))
      .map(clone);
  }

  async get(id = "default") {
    await this.init();
    const profile = this.profiles.get(String(id || "default"));
    return profile ? clone(profile) : null;
  }

  async save(input) {
    await this.init();
    const id = cleanText(input?.id, 40);
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id)) throw Error("规则配置标识无效");
    const name = cleanText(input?.name, 100);
    if (!name) throw Error("规则配置名称不能为空");
    const previous = this.profiles.get(id);
    const timestamp = this.now();
    const profile = {
      id,
      name,
      builtin: Boolean(previous?.builtin),
      rules: normalizeProfileRules(input?.rules || previous?.rules || defaultRules()),
      createdAt: previous?.createdAt || timestamp,
      updatedAt: timestamp,
    };
    this.profiles.set(id, profile);
    await this.persist();
    return clone(profile);
  }

  async delete(id) {
    await this.init();
    const key = String(id || "");
    const profile = this.profiles.get(key);
    if (!profile) throw Error("规则配置不存在");
    if (profile.builtin || key === "default") throw Error("默认规则配置不能删除");
    this.profiles.delete(key);
    await this.persist();
    return { deleted: key };
  }
}

export class ReviewLedger {
  constructor({ directory, audit = null, now = Date.now }) {
    this.directory = resolve(directory);
    this.audit = audit;
    this.now = now;
    this.items = new Map();
    this.signoffs = new Map();
    this.loaded = false;
  }

  file() {
    return join(this.directory, "ledger.json");
  }

  async init() {
    if (this.loaded) return;
    await mkdir(this.directory, { recursive: true });
    try {
      const raw = JSON.parse(await readFile(this.file(), "utf8"));
      for (const item of Array.isArray(raw?.items) ? raw.items : []) {
        if (item?.id) this.items.set(item.id, item);
      }
      for (const [key, signoff] of Object.entries(raw?.signoffs || {})) {
        if (signoff && typeof signoff === "object") this.signoffs.set(key, signoff);
      }
    } catch {}
    this.loaded = true;
  }

  async persist() {
    await atomicWrite(
      this.file(),
      JSON.stringify({
        schemaVersion: 1,
        items: [...this.items.values()],
        signoffs: Object.fromEntries(this.signoffs),
      }, null, 2),
    );
  }

  async syncFindings(projectUuid, report) {
    await this.init();
    const timestamp = this.now();
    const activeIds = new Set();
    for (const finding of report.findings || []) {
      const id = `${projectUuid}:${finding.id}`.slice(0, 260);
      activeIds.add(id);
      const previous = this.items.get(id);
      this.items.set(id, {
        id,
        projectUuid,
        reportId: report.id,
        findingId: finding.id,
        ruleId: finding.ruleId,
        severity: finding.severity,
        title: finding.title,
        message: finding.message,
        objects: finding.objects || [],
        status: previous?.status || "open",
        comment: previous?.comment || "",
        active: true,
        createdAt: previous?.createdAt || timestamp,
        updatedAt:
          previous &&
          previous.title === finding.title &&
          previous.message === finding.message &&
          previous.severity === finding.severity
            ? previous.updatedAt
            : timestamp,
        ...(previous?.resolvedAt ? { resolvedAt: previous.resolvedAt } : {}),
      });
    }
    for (const item of this.items.values()) {
      if (item.projectUuid === projectUuid && !activeIds.has(item.id)) {
        item.active = false;
        item.updatedAt = timestamp;
      }
    }
    await this.persist();
    return this.listItems(projectUuid);
  }

  async listItems(projectUuid = "") {
    await this.init();
    return [...this.items.values()]
      .filter((item) => !projectUuid || item.projectUuid === projectUuid)
      .sort((left, right) => {
        const order = { error: 0, warning: 1, info: 2 };
        return order[left.severity] - order[right.severity] || right.updatedAt - left.updatedAt;
      })
      .map(clone);
  }

  async updateItem({ id, status, comment }) {
    await this.init();
    const item = this.items.get(String(id || ""));
    if (!item) throw Error("本地审查问题不存在");
    if (!ISSUE_STATUSES.has(status)) throw Error("问题状态无效");
    if (comment !== undefined && (typeof comment !== "string" || comment.length > 1000)) {
      throw Error("本地审查注释无效");
    }
    item.status = status;
    if (comment !== undefined) item.comment = cleanText(comment, 1000);
    item.updatedAt = this.now();
    if (status === "fixed") item.resolvedAt = this.now();
    else delete item.resolvedAt;
    await this.persist();
    await this.audit?.append?.({
      type: "review.item_updated",
      projectName: item.projectUuid,
      state: item.status,
      stage: item.ruleId,
      message: `本地审查问题 ${item.ruleId} 更新为 ${item.status}`,
    });
    return clone(item);
  }

  signoffKey(projectUuid, pipelineId) {
    return `${projectUuid}\u0000${pipelineId}`;
  }

  async getSignoff(projectUuid, pipelineId) {
    await this.init();
    const stored = this.signoffs.get(this.signoffKey(projectUuid, pipelineId));
    const decisions = stored?.decisions || {};
    return {
      projectUuid,
      pipelineId,
      updatedAt: stored?.updatedAt || null,
      items: SIGNOFF_ITEMS.map((item) => ({
        ...item,
        status: decisions[item.id]?.status === "signed" ? "signed" : "pending",
        comment: decisions[item.id]?.comment || "",
        signedAt: decisions[item.id]?.signedAt || null,
        signedBy: decisions[item.id]?.signedBy || "",
      })),
    };
  }

  async updateSignoff({ projectUuid, pipelineId, itemId, status, comment = "" }) {
    await this.init();
    if (!projectUuid || !pipelineId) throw Error("签核缺少工程或流水线标识");
    const checklist = SIGNOFF_ITEMS.find((item) => item.id === itemId);
    if (!checklist) throw Error("签核项无效");
    if (!["pending", "signed"].includes(status)) throw Error("签核状态无效");
    if (typeof comment !== "string" || comment.length > 1000) throw Error("签核备注无效");
    const key = this.signoffKey(projectUuid, pipelineId);
    const previous = this.signoffs.get(key) || { decisions: {}, updatedAt: null };
    const timestamp = this.now();
    if (status === "signed") {
      previous.decisions[itemId] = {
        status: "signed",
        comment: cleanText(comment, 1000),
        signedAt: timestamp,
        signedBy: "local-user",
      };
    } else {
      previous.decisions[itemId] = {
        status: "pending",
        comment: cleanText(comment, 1000),
        signedAt: null,
        signedBy: "",
      };
    }
    previous.updatedAt = timestamp;
    this.signoffs.set(key, previous);
    await this.persist();
    await this.audit?.append?.({
      type: "review.signoff_updated",
      projectName: projectUuid,
      state: status,
      stage: itemId,
      message: `本地签核 ${itemId} 更新为 ${status}`,
    });
    return this.getSignoff(projectUuid, pipelineId);
  }
}

function checkStatusFromFindings(report, prefixes) {
  const matching = (report.findings || []).filter((finding) =>
    prefixes.some((prefix) => finding.ruleId.startsWith(prefix)),
  );
  if (
    matching.some(
      (finding) =>
        finding.ruleId.endsWith("-UNAVAILABLE") ||
        ["OFFICIAL-SCH-DRC-ERROR", "OFFICIAL-PCB-DRC-ERROR"].includes(finding.ruleId),
    )
  ) {
    return { status: "api-limited", findings: matching.length };
  }
  if (matching.some((finding) => finding.severity === "error")) {
    return { status: "failed", findings: matching.length };
  }
  return { status: "passed", findings: matching.length };
}

function pipelineSummary(checks) {
  const counts = { passed: 0, failed: 0, warning: 0, "not-run": 0, "api-limited": 0 };
  for (const check of checks) counts[check.status] = (counts[check.status] || 0) + 1;
  return {
    ...counts,
    status: counts.failed > 0
      ? "failed"
      : counts["api-limited"] > 0 || counts["not-run"] > 0
        ? "incomplete"
        : counts.warning > 0
          ? "passed_with_warnings"
          : "passed",
  };
}

export class PipelineService {
  constructor({ profiles, ledger, boms, audit = null, directory, now = Date.now, createId = randomUUID }) {
    this.profiles = profiles;
    this.ledger = ledger;
    this.boms = boms;
    this.audit = audit;
    this.directory = resolve(directory);
    this.now = now;
    this.createId = createId;
    this.lastReport = null;
    this.lastGraph = null;
  }

  async init() {
    await mkdir(this.directory, { recursive: true });
    try {
      this.lastReport = JSON.parse(await readFile(join(this.directory, "latest.json"), "utf8"));
    } catch {
      this.lastReport = null;
    }
  }

  async run(rawGraph, { profileId = "default", trigger = "manual", candidate = null } = {}) {
    await this.init();
    const profile = (await this.profiles.get(profileId)) || (await this.profiles.get("default"));
    const normalized = normalizeProjectGraph(rawGraph);
    const baseReport = analyzeProjectGraph(normalized);
    const review = applyRuleProfile(baseReport, profile);
    review.id = this.createId();
    review.trigger = ["manual", "candidate", "release"].includes(trigger) ? trigger : "manual";
    const bom = await this.boms.buildFromGraph(normalized);
    // Official checks use the unfiltered report so a local RuleProfile cannot
    // hide an official DRC failure.
    const schCheck = checkStatusFromFindings(baseReport, ["OFFICIAL-SCH", "OFFICIAL-NETLIST-ERROR"]);
    const pcbCheck = checkStatusFromFindings(baseReport, ["OFFICIAL-PCB", "OFFICIAL-NETLIST-MISMATCH"]);
    const evidenceIssueRows = (bom.rows || []).filter(
      (row) => row.missingMpn || !row.quality?.trusted || row.quality?.status === "low-quality",
    ).length;
    const checks = [
      {
        id: "review.local",
        label: "本地结构规则与证据化体检",
        status: review.summary.errors > 0 ? "failed" : review.summary.warnings > 0 ? "warning" : "passed",
        summary: review.summary,
      },
      { id: "official.schematic-drc", label: "嘉立创官方原理图 DRC", ...schCheck, executable: "official-api" },
      { id: "official.pcb-drc", label: "嘉立创官方 PCB DRC", ...pcbCheck, executable: "official-api" },
      {
        id:"hardware.pcb",label:"PCB 同版几何与铜面独立评价",
        status:baseReport.hardwarePcb.some(x=>x.status==="failed")?"failed":
          baseReport.hardwarePcb.length&&baseReport.hardwarePcb.every(x=>x.status==="passed"&&
            ["postPour","final"].includes(x.rating?.stage))?"passed":"not-run",
        boards:baseReport.hardwarePcb.map(({id,status,score,rating})=>({id,status,score,stage:rating?.stage})),
        productionEligible:false,
      },
      {
        id: "bom.part-evidence",
        label: "BOM 料号与数据手册证据",
        status: bom.summary.missingMpnLines || evidenceIssueRows ? "warning" : "passed",
        issueRows: evidenceIssueRows,
        summary: bom.summary,
      },
      { id: "candidate.verification", label: "候选副本保存重开验证", status: candidate?.state === "verified" && candidate?.semanticDiff?.matched ? "passed" : "not-run", candidate: candidate || null },
      { id: "manufacturing.export", label: "制造文件导出验证", status: "not-run", reason: "M5 未对官方 Gerber/制造导出做真实调用" },
    ];
    const summary = pipelineSummary(checks);
    const report = {
      schemaVersion: 1,
      id: this.createId(),
      generatedAt: this.now(),
      project: clone(normalized.project),
      trigger: review.trigger,
      profile: { id: profile.id, name: profile.name, version: profile.updatedAt },
      checks,
      summary,
      review,
      bom,
    };
    const items = await this.ledger.syncFindings(normalized.project.uuid, review);
    report.reviewItems = items;
    report.signoff = await this.ledger.getSignoff(normalized.project.uuid, report.id);
    this.lastGraph = normalized;
    this.lastReport = report;
    await atomicWrite(join(this.directory, "latest.json"), JSON.stringify(report, null, 2));
    await this.audit?.append?.({
      type: "pipeline.completed",
      projectName: normalized.project.name || normalized.project.uuid,
      state: summary.status,
      stage: report.trigger,
      message: `检查流水线完成：${summary.status}`,
    });
    return clone(report);
  }

  get() {
    return this.lastReport ? clone(this.lastReport) : null;
  }
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function bomCsv(bom) {
  const rows = [[
    "Reference",
    "Qty",
    "FittedQty",
    "DNP",
    "Value",
    "Footprint",
    "MPN",
    "Manufacturer",
    "EvidenceStatus",
    "EvidenceSource",
    "PriceStatus",
  ]];
  for (const row of bom.rows || []) {
    rows.push([
      row.refs.join(" "),
      row.quantity,
      row.fittedQuantity,
      row.dnp ? "yes" : "no",
      row.value,
      row.footprint,
      row.mpn,
      row.manufacturer,
      row.quality?.status || "unknown",
      row.evidenceSource?.kind || "none",
      "unknown",
    ]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export class ReleaseService {
  constructor({ root, ledger, audit = null, now = Date.now, createId = randomUUID }) {
    this.root = resolve(root);
    this.ledger = ledger;
    this.audit = audit;
    this.now = now;
    this.createId = createId;
  }

  async gate(report, signoff, items) {
    const checks = report.checks || [];
    const failedChecks = checks.filter((check) => check.status === "failed");
    const incompleteChecks = checks.filter((check) => ["warning", "not-run", "api-limited"].includes(check.status));
    const openErrors = (items || []).filter(
      (item) => item.active && item.severity === "error" && item.status === "open",
    );
    const pendingSignoffs = SIGNOFF_ITEMS.filter(
      (item) => item.required && !(signoff?.items || []).some((row) => row.id === item.id && row.status === "signed"),
    );
    const blocked = failedChecks.length > 0 || openErrors.length > 0 || pendingSignoffs.length > 0;
    const status = blocked
      ? "blocked"
      : incompleteChecks.length > 0
        ? "incomplete"
        : "ready-for-production";
    return {
      status,
      productionReady: status === "ready-for-production",
      failedChecks: failedChecks.map((check) => check.id),
      incompleteChecks: incompleteChecks.map((check) => check.id),
      openErrorItems: openErrors.map((item) => item.id),
      pendingSignoffs: pendingSignoffs.map((item) => item.id),
    };
  }

  async build({ graph, report, signoff, items, auditEvents = [], capturePreview = null, requirements }) {
    const id = `rel-${this.createId()}`;
    const folder = resolve(this.root, id);
    await mkdir(folder, { recursive: true });
    const gate = await this.gate(report, signoff, items);
    const artifacts = [];
    const writeArtifact = async (relativePath, content, type) => {
      const path = resolve(folder, relativePath);
      await atomicWrite(path, content);
      const bytes = typeof content === "string" ? Buffer.from(content) : content;
      artifacts.push({
        path: relativePath.replaceAll("\\", "/"),
        type,
        size: bytes.length,
        sha256: hashBuffer(bytes),
      });
    };
    if (requirements?.version) {
      const {projectId, ...snapshot} = requirements;
      await writeArtifact("requirements.json", JSON.stringify(snapshot, null, 2), "requirements");
    }
    await writeArtifact(
      "checks/pipeline.json",
      JSON.stringify(report, null, 2),
      "pipeline-report",
    );
    await writeArtifact(
      "checks/review.json",
      JSON.stringify(report.review, null, 2),
      "review-report",
    );
    await writeArtifact(
      "bom/bom.csv",
      bomCsv(report.bom),
      "bom",
    );
    const netlist = {
      schemaVersion: 1,
      project: report.project,
      generatedAt: this.now(),
      components: (graph.components || []).map((component) => ({
        ref: component.ref,
        name: component.name,
        manufacturerId: component.manufacturerId,
        footprint: component.footprint,
        pins: component.pins,
        source: component.source,
      })),
      nets: graph.nets || [],
      source: "EasyEDA ProjectGraph",
    };
    await writeArtifact(
      "netlist/netlist.json",
      JSON.stringify(netlist, null, 2),
      "netlist",
    );
    await writeArtifact(
      "audit/events.json",
      JSON.stringify(auditEvents, null, 2),
      "audit",
    );
    const exclusions = [];
    if (typeof capturePreview === "function") {
      try {
        const preview = await capturePreview();
        if (preview?.mime === "image/png" && typeof preview.base64 === "string" && preview.base64) {
          const bytes = Buffer.from(preview.base64, "base64");
          await writeArtifact("screenshots/current-document.png", bytes, "screenshot");
        } else {
          exclusions.push({ type: "screenshot", status: "not-run", reason: "当前文档没有可用 PNG 预览" });
        }
      } catch (error) {
        exclusions.push({ type: "screenshot", status: "not-run", reason: cleanText(error?.message || error, 300) });
      }
    } else {
      exclusions.push({ type: "screenshot", status: "not-run", reason: "发布构建未请求截图" });
    }
    exclusions.push({
      type: "manufacturing",
      status: "not-run",
      reason: "M5 未对官方 Gerber/制造导出做真实验证，不生成伪造制造文件",
    });
    await writeArtifact(
      "manufacturing/status.json",
      JSON.stringify({
        status: "not-run",
        productionReady: gate.productionReady,
        reason: "官方制造导出尚未完成实机验收",
      }, null, 2),
      "manufacturing-status",
    );
    const manifest = {
      schemaVersion: 1,
      id,
      createdAt: this.now(),
      project: report.project,
      pipelineId: report.id,
      profile: report.profile,
      trigger: report.trigger,
      gate,
      checks: report.checks,
      summary: report.summary,
      signoff,
      artifacts: [...artifacts],
      exclusions,
    };
    await atomicWrite(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2));
    await this.audit?.append?.({
      type: "release.created",
      projectName: report.project.name || report.project.uuid,
      state: gate.status,
      stage: report.trigger,
      message: `发布包 ${id} 已生成`,
      details: { operationCount: artifacts.length },
    });
    return { ...manifest, directory: folder };
  }

  async list() {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const releases = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const manifest = JSON.parse(await readFile(join(this.root, entry.name, "manifest.json"), "utf8"));
        releases.push({
          id: manifest.id,
          createdAt: manifest.createdAt,
          project: manifest.project,
          gate: manifest.gate,
          pipelineId: manifest.pipelineId,
          artifactCount: manifest.artifacts?.length || 0,
        });
      } catch {}
    }
    return releases.sort((left, right) => right.createdAt - left.createdAt);
  }

  async get(id) {
    const key = String(id || "");
    if (!/^rel-[A-Za-z0-9-]{8,80}$/.test(key)) throw Error("发布包标识无效");
    const folder = resolve(this.root, key);
    if (!folder.startsWith(this.root)) throw Error("发布包路径越界");
    const manifest = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
    return { ...manifest, directory: folder };
  }
}

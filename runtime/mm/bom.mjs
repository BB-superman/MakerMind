import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { normalizeProjectGraph } from "./review.mjs";

const TRUTHY = /^(1|true|yes|y|dnp|do not populate|do.not.populate|excluded)$/i;
const UI_EXTENSIONS = Object.freeze(["json"]);

function cleanText(value, max = 300) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function normalizeMpn(value) {
  return cleanText(value, 160).replace(/\s+/g, "").toUpperCase();
}

function normalizeToken(value) {
  return cleanText(value, 200).toLowerCase();
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function populated(value) {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

function naturalCompare(left, right) {
  return left.localeCompare(right, "en", { numeric: true, sensitivity: "base" });
}

export function propertyValue(properties, names) {
  if (!properties || typeof properties !== "object") return undefined;
  const allowed = new Set(names.map((name) => name.toLowerCase()));
  for (const [key, value] of Object.entries(properties)) {
    if (allowed.has(key.toLowerCase())) return value;
  }
  return undefined;
}

export function isDnpComponent(component) {
  const value = propertyValue(component?.otherProperty, [
    "DNP",
    "Do not populate",
    "Do Not Populate",
    "Exclude from board",
  ]);
  return typeof value === "boolean" ? value : TRUTHY.test(cleanText(String(value ?? ""), 80));
}

// Rule port from kicad-happy's MIT-licensed datasheet_score.py, commit
// 84dd153ff6bb4f9489d8d2d1876bdc94b338bda1. Adapted to plain JavaScript and
// limited to the v1.4 extraction shape used by MakerMind's evidence importer.
const BASE_FIELD_REFS = {
  package: ["code", "pin_count"],
  thermal: ["theta_ja"],
  absolute_max: ["VIN_max", "TJ_max"],
  recommended_operating: ["VIN", "TA"],
  esd: ["HBM"],
};

const CATEGORY_FIELD_REQS = {
  regulator: {
    required: ["topology", "vin_range", "vout_range", "iout_max"],
    nice: ["reference_voltage", "switching_freq", "cin_min", "cout_min", "enable_pin"],
  },
  mcu: {
    required: ["core_family", "flash_size", "ram_size", "vdd_range"],
    nice: [
      "core_speed_max",
      "gpio_count",
      "peripheral_counts",
      "reset_pin",
      "debug_interface",
      "boot_pins",
    ],
  },
  opamp: {
    required: ["opamp_topology", "channels", "vsupply_range", "gbw"],
    nice: ["slew_rate", "vos", "ib", "iq_per_amp", "vout_swing_high", "vout_swing_low"],
  },
  crystal: {
    required: ["crystal_type", "frequency", "load_capacitance", "frequency_tolerance"],
    nice: [
      "esr_max",
      "frequency_stability",
      "drive_level_max",
      "operating_temp_range",
      "mode",
      "aging",
    ],
  },
};

const TRANSISTOR_BJT = {
  required: ["transistor_type", "vceo_max", "ic_max", "hfe"],
  nice: ["vcbo_max", "vebo_max", "vce_sat", "ft", "power_dissipation"],
};
const TRANSISTOR_IGBT = {
  required: ["transistor_type", "vceo_max", "ic_max", "vce_sat"],
  nice: ["qg", "power_dissipation", "tj_max"],
};
const TRANSISTOR_FET = {
  required: ["transistor_type", "vds_max", "id_max", "rds_on"],
  nice: ["vgs_max", "vgs_th", "qg", "ciss", "power_dissipation"],
};
const DIODE_REQUIRED = {
  zener: ["diode_type", "vz", "power_dissipation"],
  tvs: ["diode_type", "breakdown_voltage", "vr_max"],
  varicap: ["diode_type", "cd", "vr_max"],
};
const DIODE_REQUIRED_DEFAULT = ["diode_type", "vf", "if_max", "vr_max"];
const DIODE_NICE = ["ir", "ifsm", "trr", "cd", "tj_max"];

function categoryFieldRequirements(category, payload) {
  if (category === "transistor") {
    const kind = typeof payload?.transistor_type === "string" ? payload.transistor_type : "";
    if (kind.startsWith("bjt")) return TRANSISTOR_BJT;
    return kind === "igbt" ? TRANSISTOR_IGBT : TRANSISTOR_FET;
  }
  if (category === "diode") {
    const kind = typeof payload?.diode_type === "string" ? payload.diode_type : "";
    return { required: DIODE_REQUIRED[kind] || DIODE_REQUIRED_DEFAULT, nice: DIODE_NICE };
  }
  return CATEGORY_FIELD_REQS[category];
}

function pinoutCompleteness(extraction) {
  const pinout = extraction?.base?.pinout || [];
  if (!Array.isArray(pinout) || pinout.length === 0) return 0;
  const fields = ["name", "type", "power_domain", "evidence"];
  let earned = 0;
  let total = 0;
  for (const pin of pinout) {
    if (!pin || typeof pin !== "object") continue;
    total += fields.length;
    for (const field of fields) if (populated(pin[field])) earned++;
  }
  return total ? earned / total : 0;
}

function baseCompleteness(extraction) {
  const base = extraction?.base;
  if (!base || typeof base !== "object" || base._extraction_failed) return 0;
  let earned = 0;
  let total = 0;
  for (const [block, keys] of Object.entries(BASE_FIELD_REFS)) {
    total += keys.length;
    const value = base[block];
    if (!value || typeof value !== "object") continue;
    for (const key of keys) if (populated(value[key])) earned++;
  }
  return total ? earned / total : 0;
}

function categoryCompleteness(extraction) {
  const categories = Array.isArray(extraction?.categories) ? extraction.categories : [];
  if (!categories.length) return 0;
  const fractions = [];
  for (const category of categories) {
    const payload = extraction[category];
    const spec =
      payload && typeof payload === "object" && !payload._extraction_failed
        ? categoryFieldRequirements(category, payload)
        : null;
    if (!spec) {
      fractions.push(0);
      continue;
    }
    const required = spec.required.length
      ? spec.required.filter((field) => populated(payload[field])).length / spec.required.length
      : 1;
    const nice = spec.nice.length
      ? spec.nice.filter((field) => populated(payload[field])).length / spec.nice.length
      : 1;
    fractions.push(0.7 * required + 0.3 * nice);
  }
  return fractions.reduce((total, value) => total + value, 0) / fractions.length;
}

export function scoreKicadHappyExtraction(extraction) {
  const dims = {
    pinout_completeness: pinoutCompleteness(extraction),
    base_completeness: baseCompleteness(extraction),
    category_extension_completeness: categoryCompleteness(extraction),
  };
  const weights = {
    pinout_completeness: 0.2,
    base_completeness: 0.25,
    category_extension_completeness: 0.25,
  };
  const scored = Object.keys(dims).filter(
    (key) =>
      key !== "category_extension_completeness" ||
      (Array.isArray(extraction?.categories) && extraction.categories.length > 0),
  );
  const totalWeight = scored.reduce((total, key) => total + weights[key], 0);
  const weighted =
    scored.reduce((total, key) => total + dims[key] * weights[key], 0) / totalWeight;
  const issues = [];
  if (dims.pinout_completeness === 0) issues.push("数据手册提取没有引脚信息");
  if (dims.base_completeness < 0.4) issues.push("封装、极限参数或推荐工作条件不完整");
  if (
    Array.isArray(extraction?.categories) &&
    extraction.categories.length &&
    dims.category_extension_completeness < 0.6
  ) {
    issues.push("器件类别专有参数不完整");
  }
  return { score: Math.round(weighted * 100), dimensions: dims, weights, issues };
}

function normalizeEvidenceEntry(item) {
  if (!item) return null;
  const values = Array.isArray(item) ? item : [item];
  const primary = values.find((value) => value && typeof value === "object") || {};
  if (!Object.keys(primary).length) return null;
  return {
    condition: primary.condition ?? null,
    min: Number.isFinite(primary.min) ? primary.min : null,
    typ: Number.isFinite(primary.typ) ? primary.typ : null,
    max: Number.isFinite(primary.max) ? primary.max : null,
    unit: cleanText(primary.unit, 30) || null,
    notes: cleanText(primary.notes, 300) || null,
    evidence: primary.evidence || null,
    values: values.map((value) => ({
      condition: value?.condition ?? null,
      min: Number.isFinite(value?.min) ? value.min : null,
      typ: Number.isFinite(value?.typ) ? value.typ : null,
      max: Number.isFinite(value?.max) ? value.max : null,
      unit: cleanText(value?.unit, 30) || null,
      notes: cleanText(value?.notes, 300) || null,
      evidence: value?.evidence || null,
    })),
  };
}

function normalizePin(pin) {
  if (!pin || typeof pin !== "object") return null;
  const numbers = Array.isArray(pin.numbers)
    ? pin.numbers.map((value) => cleanText(String(value), 30)).filter(Boolean)
    : [cleanText(String(pin.number ?? ""), 30)].filter(Boolean);
  const name = cleanText(pin.name, 120);
  if (!numbers.length || !name) return null;
  return {
    numbers,
    name,
    type: cleanText(pin.type, 60) || null,
    description: cleanText(pin.description, 400) || null,
    powerDomain: cleanText(pin.power_domain || pin.powerDomain, 80) || null,
    notes: cleanText(pin.notes, 300) || null,
    evidence: pin.evidence || null,
  };
}

function evidenceQuality(score, issues = []) {
  if (!Number.isFinite(score)) {
    return { status: "unknown", score: null, trusted: false, issues: [...issues] };
  }
  const trusted = score >= 60;
  return {
    status: trusted ? "verified" : "low-quality",
    score: Math.max(0, Math.min(100, Math.round(score))),
    trusted,
    issues: [...issues],
  };
}

function normalizeImportedEvidence(raw, fileHash, importedAt) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw Error("数据手册证据必须是 JSON 对象");
  }
  const isKicad =
    raw.base &&
    typeof raw.base === "object" &&
    raw.source &&
    typeof raw.source === "object" &&
    raw.extraction &&
    typeof raw.extraction === "object";
  if (isKicad) {
    const base = raw.base;
    const source = raw.source;
    const mpn = cleanText(source.mpn, 160);
    const manufacturer = cleanText(source.manufacturer, 160);
    if (!mpn) throw Error("数据手册证据缺少 MPN");
    const computed = scoreKicadHappyExtraction(raw);
    const stored = Number.isFinite(raw.extraction?.quality_score)
      ? raw.extraction.quality_score
      : null;
    const score = stored === null ? computed.score : Math.min(stored, computed.score);
    const absoluteMax = {};
    for (const [key, value] of Object.entries(base.absolute_max || {})) {
      const normalized = normalizeEvidenceEntry(value);
      if (normalized) absoluteMax[key] = normalized;
    }
    const recommended = {};
    for (const [key, value] of Object.entries(base.recommended_operating || {})) {
      const normalized = normalizeEvidenceEntry(value);
      if (normalized) recommended[key] = normalized;
    }
    return {
      schemaVersion: 1,
      key: normalizeMpn(mpn),
      mpn,
      manufacturer,
      aliases: [mpn, source.lcsc, source.supplier_id]
        .map(normalizeMpn)
        .filter(Boolean),
      description: cleanText(base.description, 1000),
      family: cleanText(base.family, 240),
      package: base.package && typeof base.package === "object" ? clone(base.package) : null,
      pinout: Array.isArray(base.pinout) ? base.pinout.map(normalizePin).filter(Boolean) : [],
      absoluteMax,
      recommendedOperating: recommended,
      lifecycle: raw.lifecycle || { status: "unknown", source: null },
      alternates: Array.isArray(raw.alternates)
        ? raw.alternates
            .filter((item) => item && typeof item === "object" && cleanText(item.mpn, 160))
            .slice(0, 24)
            .map((item) => ({
              mpn: cleanText(item.mpn, 160),
              manufacturer: cleanText(item.manufacturer, 160),
              reason: cleanText(item.reason, 300),
              source: item.source || null,
            }))
        : [],
      source: {
        kind: "kicad-happy-datasheet-extraction",
        version: `${cleanText(raw.schema_version?.base, 20)}/${cleanText(raw.extraction?.extractor_schema_version, 20)}`,
        datasheetSha256: cleanText(source.sha256, 80) || null,
        importedFileSha256: fileHash,
        sourceUrl: cleanText(source.source_url, 500) || null,
        datasheetRevision: cleanText(source.datasheet_revision, 80) || null,
        datasheetDate: cleanText(source.datasheet_date, 80) || null,
        pageCount: Number.isInteger(source.page_count) ? source.page_count : null,
        importedAt,
      },
      quality: evidenceQuality(score, computed.issues),
      extractionDimensions: computed.dimensions,
    };
  }

  if (raw.kind === "makermind-part-evidence" && raw.schemaVersion === 1) {
    const mpn = cleanText(raw.mpn, 160);
    if (!mpn) throw Error("器件证据缺少 MPN");
    const sourceInput = raw.source && typeof raw.source === "object" ? raw.source : {};
    const qualityInput = raw.quality && typeof raw.quality === "object" ? raw.quality : {};
    const score = Number.isFinite(qualityInput.score) ? qualityInput.score : null;
    const pinout = Array.isArray(raw.pinout) ? raw.pinout.map(normalizePin).filter(Boolean) : [];
    const absoluteMax = {};
    for (const [key, value] of Object.entries(raw.absoluteMax || {})) {
      const normalized = normalizeEvidenceEntry(value);
      if (normalized) absoluteMax[key] = normalized;
    }
    return {
      schemaVersion: 1,
      key: normalizeMpn(mpn),
      mpn,
      manufacturer: cleanText(raw.manufacturer, 160),
      aliases: [
        mpn,
        ...(Array.isArray(raw.aliases) ? raw.aliases : []),
      ]
        .map(normalizeMpn)
        .filter(Boolean),
      description: cleanText(raw.description, 1000),
      family: cleanText(raw.family, 240),
      package: raw.package && typeof raw.package === "object" ? clone(raw.package) : null,
      pinout,
      absoluteMax,
      recommendedOperating:
        raw.recommendedOperating && typeof raw.recommendedOperating === "object"
          ? clone(raw.recommendedOperating)
          : {},
      lifecycle:
        raw.lifecycle && typeof raw.lifecycle === "object"
          ? clone(raw.lifecycle)
          : { status: "unknown", source: null },
      alternates: Array.isArray(raw.alternates)
        ? raw.alternates
            .filter((item) => item && typeof item === "object" && cleanText(item.mpn, 160))
            .slice(0, 24)
            .map((item) => ({
              mpn: cleanText(item.mpn, 160),
              manufacturer: cleanText(item.manufacturer, 160),
              reason: cleanText(item.reason, 300),
              source: item.source || null,
            }))
        : [],
      source: {
        kind: "makermind-structured-evidence",
        version: cleanText(sourceInput.version, 80) || "1",
        datasheetSha256: cleanText(sourceInput.sha256, 80) || null,
        importedFileSha256: fileHash,
        sourceUrl: cleanText(sourceInput.url, 500) || null,
        datasheetRevision: cleanText(sourceInput.revision, 80) || null,
        datasheetDate: cleanText(sourceInput.date, 80) || null,
        pageCount: Number.isInteger(sourceInput.pageCount) ? sourceInput.pageCount : null,
        importedAt,
      },
      quality: evidenceQuality(score, Array.isArray(qualityInput.issues) ? qualityInput.issues.map((item) => cleanText(item, 300)).slice(0, 20) : []),
    };
  }
  throw Error("无法识别器件证据格式");
}

export class PartEvidenceStore {
  constructor({ directory, now = Date.now }) {
    this.directory = resolve(directory);
    this.now = now;
    this.parts = new Map();
    this.loaded = false;
  }

  file() {
    return join(this.directory, "evidence.json");
  }

  async init() {
    if (this.loaded) return;
    await mkdir(this.directory, { recursive: true });
    try {
      const raw = JSON.parse(await readFile(this.file(), "utf8"));
      for (const evidence of Array.isArray(raw?.parts) ? raw.parts : []) {
        if (evidence?.key) this.parts.set(evidence.key, evidence);
      }
    } catch {}
    this.loaded = true;
  }

  async persist() {
    await mkdir(this.directory, { recursive: true });
    const path = this.file();
    await writeFile(
      path + ".tmp",
      JSON.stringify({ schemaVersion: 1, parts: [...this.parts.values()] }, null, 2),
    );
    await rename(path + ".tmp", path);
  }

  async upsert(evidence) {
    await this.init();
    if (!evidence?.key || !evidence?.mpn) throw Error("器件证据缺少标识");
    this.parts.set(evidence.key, evidence);
    await this.persist();
    return clone(evidence);
  }

  async importFile(path) {
    await this.init();
    const absolute = resolve(String(path || ""));
    const info = await stat(absolute);
    if (!info.isFile() || info.size > 10 * 1024 * 1024) {
      throw Error("器件证据文件无效或超过 10MB");
    }
    if (!absolute.toLowerCase().endsWith(".json")) {
      throw Error("当前器件证据导入支持 JSON 格式");
    }
    const bytes = await readFile(absolute);
    const hash = createHash("sha256").update(bytes).digest("hex");
    let raw;
    try {
      raw = JSON.parse(bytes.toString("utf8"));
    } catch {
      throw Error("器件证据 JSON 无法解析");
    }
    const items = Array.isArray(raw) ? raw : [raw];
    const imported = [];
    for (const item of items.slice(0, 256)) {
      const evidence = normalizeImportedEvidence(item, hash, this.now());
      this.parts.set(evidence.key, evidence);
      imported.push(evidence);
    }
    if (!imported.length) throw Error("文件中没有可导入的器件证据");
    await this.persist();
    return {
      imported: imported.length,
      fileSha256: hash,
      parts: imported.map((item) => ({
        mpn: item.mpn,
        manufacturer: item.manufacturer,
        quality: item.quality,
        pins: item.pinout.length,
      })),
    };
  }

  async get(mpnOrAlias) {
    await this.init();
    const key = normalizeMpn(mpnOrAlias);
    if (!key) return null;
    if (this.parts.has(key)) return clone(this.parts.get(key));
    for (const evidence of this.parts.values()) {
      if (evidence.aliases?.includes(key)) return clone(evidence);
    }
    return null;
  }

  async findForComponent(component) {
    await this.init();
    const candidates = [component?.manufacturerId, component?.supplierId, component?.mpn]
      .map(normalizeMpn)
      .filter(Boolean);
    for (const candidate of candidates) {
      if (this.parts.has(candidate)) return clone(this.parts.get(candidate));
      for (const evidence of this.parts.values()) {
        if (evidence.aliases?.includes(candidate)) return clone(evidence);
      }
    }
    return null;
  }

  async list() {
    await this.init();
    return [...this.parts.values()]
      .sort((left, right) => left.mpn.localeCompare(right.mpn))
      .map(clone);
  }
}

function componentTarget(graph, component, pcb = false) {
  if (pcb) {
    const board = graph.pcbBoards.find(
      (item) => item.boardId === component.boardId && item.components.some((entry) => entry.ref === component.ref),
    );
    const pcbComponent = board?.components.find((entry) => entry.ref === component.ref);
    if (!board || !pcbComponent?.primitiveId) return null;
    return {
      projectUuid: graph.project.uuid,
      boardId: component.boardId,
      documentId: board.pcbId,
      documentType: "pcb",
      primitiveId: pcbComponent.primitiveId,
      ref: component.ref,
    };
  }
  if (!component.primitiveId || !component.pageId) return null;
  return {
    projectUuid: graph.project.uuid,
    boardId: component.boardId,
    documentId: component.pageId,
    documentType: "schematic",
    primitiveId: component.primitiveId,
    ref: component.ref,
  };
}

function publicRow(row) {
  const { targets, members, ...rest } = row;
  return clone(rest);
}

export class BomService {
  constructor({ evidence, adapter, now = Date.now }) {
    this.evidence = evidence;
    this.adapter = adapter;
    this.now = now;
    this.last = null;
  }

  async buildFromGraph(rawGraph) {
    const graph = rawGraph?.schemaVersion === 1 && Array.isArray(rawGraph.components) ? rawGraph : normalizeProjectGraph(rawGraph);
    const groups = new Map();
    const excluded = [];
    for (const component of graph.components || []) {
      if (component.addIntoBom === false) {
        excluded.push({
          ref: component.ref,
          reason: "not-in-bom",
          value: component.name || "",
          footprint: component.footprint || "",
          mpn: component.manufacturerId || component.supplierId || "",
        });
        continue;
      }
      const dnp = isDnpComponent(component);
      const mpn = cleanText(component.manufacturerId || component.supplierId, 160);
      const basis = mpn
        ? `mpn:${normalizeMpn(mpn)}`
        : `value:${normalizeToken(component.name)}|${normalizeToken(component.footprint)}`;
      const key = `${basis}|dnp:${dnp ? "yes" : "no"}`;
      const list = groups.get(key) || [];
      list.push({ component, dnp, mpn });
      groups.set(key, list);
    }
    const rows = [];
    for (const [key, membersWithMeta] of groups) {
      const members = membersWithMeta.map((item) => item.component);
      const first = members[0];
      const dnp = membersWithMeta[0].dnp;
      const mpn = membersWithMeta.find((item) => item.mpn)?.mpn || "";
      const evidence = await this.evidence.findForComponent(
        members.find((item) => item.manufacturerId || item.supplierId) || first,
      );
      const refs = members.map((item) => item.ref).sort(naturalCompare);
      const targets = [];
      for (const member of members) {
        const pcbTarget = componentTarget(graph, member, true);
        const schematicTarget = componentTarget(graph, member, false);
        if (pcbTarget) targets.push(pcbTarget);
        if (schematicTarget) targets.push(schematicTarget);
      }
      const quality = evidence?.quality || {
        status: "unknown",
        score: null,
        trusted: false,
        issues: ["未导入该器件的数据手册证据"],
      };
      const issues = [];
      if (!mpn) issues.push("missing-mpn");
      if (!evidence) issues.push("unknown-evidence");
      if (evidence && !quality.trusted) issues.push("low-quality-evidence");
      if (dnp) issues.push("dnp");
      rows.push({
        key,
        refs,
        quantity: refs.length,
        fittedQuantity: dnp ? 0 : refs.length,
        dnp,
        value: first.name || "",
        footprint: first.footprint || "",
        mpn,
        manufacturer: evidence?.manufacturer || first.manufacturer || "",
        supplierId: first.supplierId || "",
        supplierPackage: first.supplierPackage || first.otherProperty?.["Supplier Footprint"] || "",
        datasheet: first.datasheet || first.otherProperty?.Datasheet || "",
        identityConflict: members.some(item=>item.supplierId!==first.supplierId || item.footprint!==first.footprint),
        missingMpn: !mpn,
        issues,
        price: { status: "unknown", amount: null, currency: null },
        lifecycle: evidence?.lifecycle || { status: "unknown", source: null },
        package: evidence?.package || {
          code: first.footprint || null,
          source: "easyda-footprint",
          pinCount: null,
        },
        pinCount: evidence?.pinout?.length ?? null,
        voltageLimits: evidence?.absoluteMax || {},
        quality,
        evidenceSource: evidence?.source || {
          kind: "none",
          version: "",
          importedAt: null,
        },
        alternates: evidence?.alternates || [],
        targets,
        members,
      });
    }
    rows.sort((left, right) => naturalCompare(left.refs[0] || "", right.refs[0] || ""));
    excluded.sort((left, right) => naturalCompare(left.ref, right.ref));
    const bomComponents = rows.reduce((total, row) => total + row.quantity, 0);
    const publicBom = {
      schemaVersion: 1,
      generatedAt: this.now(),
      project: clone(graph.project),
      rows: rows.map(publicRow),
      excluded,
      summary: {
        bomComponents,
        fittedQuantity: rows.reduce((total, row) => total + row.fittedQuantity, 0),
        lineCount: rows.length,
        dnpComponents: rows
          .filter((row) => row.dnp)
          .reduce((total, row) => total + row.quantity, 0),
        missingMpnLines: rows.filter((row) => row.missingMpn).length,
        unknownEvidenceLines: rows.filter((row) => !row.evidenceSource || row.evidenceSource.kind === "none").length,
        trustedEvidenceLines: rows.filter((row) => row.quality.trusted).length,
        lowQualityLines: rows.filter((row) => row.quality.status === "low-quality").length,
        priceStatus: "unknown",
      },
    };
    this.last = { graph, rows, publicBom };
    return clone(publicBom);
  }

  current() {
    return this.last ? clone(this.last.publicBom) : null;
  }

  async rebuildEvidence() {
    return this.last ? this.buildFromGraph(this.last.graph) : null;
  }

  async highlight(refs) {
    if (!this.last) throw Error("请先读取当前工程 BOM");
    if (!Array.isArray(refs) || refs.length < 1 || refs.length > 64) {
      throw Error("BOM 高亮位号列表无效");
    }
    const requested = [...new Set(refs.map((ref) => cleanText(String(ref), 40).toUpperCase()))]
      .filter((ref) => /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/.test(ref));
    if (!requested.length) throw Error("BOM 高亮位号列表无效");
    const targets = [];
    for (const ref of requested) {
      const row = this.last.rows.find((item) => item.refs.includes(ref));
      if (!row) throw Error(`BOM 中找不到位号 ${ref}`);
      const target =
        row.targets.find((item) => item.ref === ref && item.documentType === "pcb") ||
        row.targets.find((item) => item.ref === ref);
      if (!target) throw Error(`位号 ${ref} 没有可定位的真实工程图元`);
      targets.push(target);
    }
    if (typeof this.adapter.highlightComponents !== "function") {
      throw Error("当前 EDA 适配器不支持 BOM 多对象高亮");
    }
    const result = await this.adapter.highlightComponents(targets);
    return {
      requested,
      selectedRefs: result.selectedRefs || [],
      skippedRefs: result.skippedRefs || [],
      documentId: result.documentId || targets[0].documentId,
      documentType: targets[0].documentType,
      zoomed: result.zoomed === true,
      selected: result.selected === true,
    };
  }
}

export const BOM_IMPORT_EXTENSIONS = UI_EXTENSIONS;

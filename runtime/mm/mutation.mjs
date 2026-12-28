import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";

export const MUTATION_STATES = [
  "proposed",
  "copying",
  "applying",
  "verifying",
  "verified",
  "failed",
  "interrupted",
  "rolledBack",
  "discarded",
];

const REF = /^[A-Za-z][\w.-]{0,39}$/;
const ACTIVE_STATES = new Set(["copying", "applying", "verifying"]);

function mutationError(code, message, detail) {
  const error = Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function sameNumber(left, right) {
  return typeof left === "number" && typeof right === "number"
    ? Math.abs(left - right) <= 1e-6
    : left === right;
}

export function validateOperation(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw mutationError("INVALID_OPERATION", "变更操作格式无效");
  }
  const kind = raw.kind;
  if (kind !== "schematic.setComponentName" && kind !== "pcb.moveComponentBy") {
    throw mutationError("INVALID_OPERATION", "暂不支持该变更操作");
  }
  const allowed =
    kind === "schematic.setComponentName"
      ? new Set(["kind", "ref", "expected", "value"])
      : new Set(["kind", "ref", "dx", "dy"]);
  if (Object.keys(raw).some((key) => !allowed.has(key))) {
    throw mutationError("INVALID_OPERATION", "变更操作包含未允许的参数");
  }
  if (!REF.test(cleanText(raw.ref))) {
    throw mutationError("INVALID_OPERATION", "器件位号格式无效");
  }
  const ref = cleanText(raw.ref);
  if (kind === "schematic.setComponentName") {
    const expected = cleanText(raw.expected);
    const value = cleanText(raw.value);
    if (expected.length > 80 || /[\x00-\x1f\x7f]/.test(expected)) {
      throw mutationError("INVALID_VALUE", "修改前的器件值无效");
    }
    if (!value || value.length > 80 || /[\x00-\x1f\x7f]/.test(value)) {
      throw mutationError("INVALID_VALUE", "新的器件值无效");
    }
    if (expected && expected === value) {
      throw mutationError("NO_CHANGE", "新的器件值与当前值相同");
    }
    return { kind, ref, expected, value };
  }
  const dx = raw.dx;
  const dy = raw.dy;
  if (
    typeof dx !== "number" ||
    typeof dy !== "number" ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    Math.abs(dx) > 100000 ||
    Math.abs(dy) > 100000 ||
    (dx === 0 && dy === 0)
  ) {
    throw mutationError("INVALID_VALUE", "移动距离无效");
  }
  return { kind, ref, dx, dy };
}

async function walkFiles(root, current = root, files = []) {
  const entries = await readdir(current, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const full = join(current, entry.name);
    if (entry.isSymbolicLink()) {
      throw mutationError("UNSAFE_PROJECT", "工程目录包含符号链接，无法安全处理");
    }
    if (entry.isDirectory()) {
      await walkFiles(root, full, files);
    } else if (entry.isFile()) {
      files.push(full);
    } else {
      throw mutationError("UNSAFE_PROJECT", "工程目录包含不支持的文件类型");
    }
  }
  return files;
}

export async function manifestDirectory(root) {
  const absolute = resolve(root);
  const info = await stat(absolute);
  if (!info.isDirectory()) {
    throw mutationError("UNSUPPORTED_SOURCE", "当前只支持本地 .eprj3 文件夹工程");
  }
  const paths = await walkFiles(absolute);
  const files = [];
  const aggregate = createHash("sha256");
  for (const path of paths) {
    const bytes = await readFile(path);
    const relativePath = relative(absolute, path).replaceAll("\\", "/");
    const hash = createHash("sha256").update(bytes).digest("hex");
    files.push({ path: relativePath, size: bytes.length, hash });
    aggregate.update(relativePath).update("\0").update(String(bytes.length)).update("\0");
    aggregate.update(bytes).update("\0");
  }
  return { fingerprint: aggregate.digest("hex"), files };
}

async function copyDirectory(source, target) {
  await mkdir(target, { recursive: true });
  const paths = await walkFiles(source);
  for (const path of paths) {
    const destination = join(target, relative(source, path));
    await mkdir(resolve(destination, ".."), { recursive: true });
    await copyFile(path, destination);
  }
}

function compareManifests(before, after) {
  const previous = new Map(before.files.map((file) => [file.path, file]));
  const current = new Map(after.files.map((file) => [file.path, file]));
  const changed = [];
  for (const path of [...new Set([...previous.keys(), ...current.keys()])].sort()) {
    const left = previous.get(path);
    const right = current.get(path);
    if (!left || !right || left.size !== right.size || left.hash !== right.hash) changed.push(path);
  }
  return changed;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function componentView(component, type) {
  return {
    ref: String(component.ref || "").toUpperCase(),
    name: typeof component.name === "string" ? component.name : "",
    manufacturerId:
      typeof component.manufacturerId === "string" ? component.manufacturerId : "",
    footprint:
      typeof component.footprint === "string"
        ? component.footprint
        : typeof component.footprint?.name === "string"
          ? component.footprint.name
          : "",
    x: typeof component.x === "number" && Number.isFinite(component.x) ? component.x : null,
    y: typeof component.y === "number" && Number.isFinite(component.y) ? component.y : null,
    rotation:
      typeof component.rotation === "number" && Number.isFinite(component.rotation)
        ? component.rotation
        : 0,
    type,
  };
}

function snapshotDoc(doc, type) {
  const components = (Array.isArray(doc.components) ? doc.components : [])
    .filter((component) => cleanText(component?.ref))
    .map((component) => componentView(component, type))
    .sort((left, right) => left.ref.localeCompare(right.ref));
  return {
    uuid: String(doc.uuid || ""),
    name: String(doc.name || ""),
    type,
    components,
    ...(type === "pcb"
      ? {
          nets: [...new Set((Array.isArray(doc.nets) ? doc.nets : []).map(String))].sort(),
        }
      : {}),
  };
}

export function normalizeSnapshot(raw) {
  return {
    project: String(raw?.project || ""),
    schematics: (Array.isArray(raw?.schematics) ? raw.schematics : [])
      .map((doc) => snapshotDoc(doc, "schematic"))
      .sort((left, right) => left.uuid.localeCompare(right.uuid)),
    pcbs: (Array.isArray(raw?.pcbs) ? raw.pcbs : [])
      .map((doc) => snapshotDoc(doc, "pcb"))
      .sort((left, right) => left.uuid.localeCompare(right.uuid)),
  };
}

function targetCandidates(snapshot, operation) {
  const docs = operation.kind === "schematic.setComponentName" ? snapshot.schematics : snapshot.pcbs;
  const matches = [];
  for (const doc of docs) {
    for (const component of doc.components) {
      if (component.ref === operation.ref.toUpperCase()) {
        matches.push({ doc, component });
      }
    }
  }
  return matches;
}

function rawComponent(snapshot, kind, documentUuid, ref) {
  return snapshot[kind === "schematic.setComponentName" ? "schematics" : "pcbs"]
    .find((doc) => doc.uuid === documentUuid)
    ?.components.find((component) => component.ref === ref.toUpperCase());
}

export function planTarget(snapshotInput, operationInput) {
  const operation = validateOperation(operationInput);
  const snapshot = normalizeSnapshot(snapshotInput);
  const matches = targetCandidates(snapshot, operation);
  if (matches.length === 0) {
    throw mutationError("TARGET_NOT_FOUND", `当前工程中找不到位号 ${operation.ref}`);
  }
  if (matches.length > 1) {
    throw mutationError("TARGET_DUPLICATED", `位号 ${operation.ref} 不唯一，无法安全修改`);
  }
  const [{ doc, component }] = matches;
  if (operation.kind === "schematic.setComponentName") {
    if (component.name !== operation.expected) {
      throw mutationError(
        "TARGET_CHANGED",
        `${operation.ref} 当前值为 ${component.name || "空"}，与计划中的 ${operation.expected} 不一致`,
      );
    }
    return {
      documentUuid: doc.uuid,
      documentName: doc.name,
      documentType: "原理图",
      ref: component.ref,
      primitiveId: "",
      before: {
        ref: component.ref,
        name: component.name,
        manufacturerId: component.manufacturerId,
        footprint: component.footprint,
      },
      expectedAfter: {
        ref: component.ref,
        name: operation.value,
        manufacturerId: component.manufacturerId,
        footprint: component.footprint,
      },
    };
  }
  if (component.x === null || component.y === null) {
    throw mutationError("TARGET_UNSUPPORTED", `${operation.ref} 没有可读取的 PCB 坐标`);
  }
  return {
    documentUuid: doc.uuid,
    documentName: doc.name,
    documentType: "PCB",
    ref: component.ref,
    primitiveId: "",
    before: {
      ref: component.ref,
      x: component.x,
      y: component.y,
      rotation: component.rotation,
      footprint: component.footprint,
    },
    expectedAfter: {
      ref: component.ref,
      x: component.x + operation.dx,
      y: component.y + operation.dy,
      rotation: component.rotation,
      footprint: component.footprint,
    },
  };
}

function addChange(changes, path, before, after) {
  changes.push({ path, before, after });
}

export function semanticChanges(beforeInput, afterInput) {
  const before = normalizeSnapshot(beforeInput);
  const after = normalizeSnapshot(afterInput);
  const changes = [];
  if (before.project !== after.project) {
    addChange(changes, "project", before.project, after.project);
  }
  for (const [group, type] of [
    ["schematics", "schematic"],
    ["pcbs", "pcb"],
  ]) {
    const left = new Map(before[group].map((doc) => [doc.uuid, doc]));
    const right = new Map(after[group].map((doc) => [doc.uuid, doc]));
    for (const uuid of [...new Set([...left.keys(), ...right.keys()])].sort()) {
      const a = left.get(uuid);
      const b = right.get(uuid);
      if (!a || !b) {
        addChange(changes, `${type}.${uuid}`, Boolean(a), Boolean(b));
        continue;
      }
      if (a.name !== b.name) addChange(changes, `${type}.${uuid}.name`, a.name, b.name);
      const ac = new Map(a.components.map((component) => [component.ref, component]));
      const bc = new Map(b.components.map((component) => [component.ref, component]));
      for (const ref of [...new Set([...ac.keys(), ...bc.keys()])].sort()) {
        const x = ac.get(ref);
        const y = bc.get(ref);
        const base = `${type}.${uuid}.components.${ref}`;
        if (!x || !y) {
          addChange(changes, base, Boolean(x), Boolean(y));
          continue;
        }
        for (const key of ["name", "manufacturerId", "footprint", "x", "y", "rotation"]) {
          const same =
            key === "x" || key === "y" || key === "rotation"
              ? sameNumber(x[key], y[key])
              : x[key] === y[key];
          if (!same) addChange(changes, `${base}.${key}`, x[key], y[key]);
        }
      }
      if (type === "pcb") {
        const an = new Set(a.nets || []);
        const bn = new Set(b.nets || []);
        for (const net of [...new Set([...an, ...bn])].sort()) {
          if (an.has(net) !== bn.has(net)) {
            addChange(changes, `pcb.${uuid}.nets.${net}`, an.has(net), bn.has(net));
          }
        }
      }
    }
  }
  return changes.sort((x, y) => x.path.localeCompare(y.path));
}

function expectedChanges(target, operation) {
  if (operation.kind === "schematic.setComponentName") {
    return [
      {
        path: `schematic.${target.documentUuid}.components.${target.ref}.name`,
        before: operation.expected,
        after: operation.value,
      },
    ].sort((x, y) => x.path.localeCompare(y.path));
  }
  return [
    {
      path: `pcb.${target.documentUuid}.components.${target.ref}.x`,
      before: target.before.x,
      after: target.expectedAfter.x,
    },
    {
      path: `pcb.${target.documentUuid}.components.${target.ref}.y`,
      before: target.before.y,
      after: target.expectedAfter.y,
    },
  ].sort((x, y) => x.path.localeCompare(y.path));
}

function sameChanges(actual, expected) {
  if (actual.length !== expected.length) return false;
  return actual.every((change, index) => {
    const planned = expected[index];
    return (
      change.path === planned.path &&
      (sameNumber(change.before, planned.before) || change.before === planned.before) &&
      (sameNumber(change.after, planned.after) || change.after === planned.after)
    );
  });
}

function reopenedTarget(snapshot, transaction) {
  const kind =
    transaction.operation.kind === "schematic.setComponentName"
      ? "schematic.setComponentName"
      : "pcb.moveComponentBy";
  const component = rawComponent(
    snapshot,
    kind,
    transaction.target.documentUuid,
    transaction.target.ref,
  );
  if (!component) return null;
  return transaction.operation.kind === "schematic.setComponentName"
    ? {
        ref: component.ref,
        name: component.name,
        manufacturerId: component.manufacturerId,
        footprint: component.footprint,
      }
    : {
        ref: component.ref,
        x: component.x,
        y: component.y,
        rotation: component.rotation,
        footprint: component.footprint,
      };
}

function publicTransaction(transaction) {
  return {
    id: transaction.id,
    state: transaction.state,
    projectName: transaction.projectName,
    sourcePath: transaction.sourcePath,
    candidatePath: transaction.state === "proposed" ? "" : transaction.candidatePath,
    sourceFingerprint: transaction.sourceFingerprint,
    baselineFingerprint: transaction.baselineFingerprint || "",
    operation: clone(transaction.operation),
    target: clone(transaction.target),
    before: clone(transaction.before),
    expectedAfter: clone(transaction.expectedAfter),
    ...(transaction.reopenedAfter ? { reopenedAfter: clone(transaction.reopenedAfter) } : {}),
    ...(transaction.semanticDiff ? { semanticDiff: clone(transaction.semanticDiff) } : {}),
    ...(transaction.changedFiles ? { changedFiles: [...transaction.changedFiles] } : {}),
    ...(transaction.restoredFingerprint
      ? { restoredFingerprint: transaction.restoredFingerprint }
      : {}),
    ...(transaction.error ? { error: clone(transaction.error) } : {}),
    edaVersion: transaction.edaVersion,
    createdAt: transaction.createdAt,
    updatedAt: transaction.updatedAt,
  };
}

export class MutationService {
  constructor({ root, adapter, now = Date.now, createId = randomUUID }) {
    this.root = resolve(root);
    this.adapter = adapter;
    this.now = now;
    this.createId = createId;
    this.busy = new Set();
    this.cache = new Map();
    this.loaded = false;
  }

  async init() {
    if (this.loaded) return;
    await mkdir(this.root, { recursive: true });
    let entries = [];
    try {
      entries = await readdir(this.root, { withFileTypes: true });
    } catch {}
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = join(this.root, entry.name, "transaction.json");
      try {
        const transaction = JSON.parse(await readFile(manifestPath, "utf8"));
        if (transaction?.id === entry.name && MUTATION_STATES.includes(transaction.state)) {
          if (ACTIVE_STATES.has(transaction.state)) {
            const orphanedSession = transaction.edaSessionId;
            transaction.state = "interrupted";
            transaction.edaSessionId = "";
            transaction.error = {
              code: "INTERRUPTED",
              message: "上次工程修改在完成前中断，请检查候选副本或放弃该事务",
            };
            transaction.updatedAt = this.now();
            await this.persist(transaction);
            if (orphanedSession && this.adapter.closeSession) {
              try {
                await this.adapter.closeSession(orphanedSession);
              } catch {}
            }
          }
          this.cache.set(transaction.id, transaction);
        }
      } catch {}
    }
    this.loaded = true;
  }

  async persist(transaction) {
    const folder = this.transactionFolder(transaction.id);
    await mkdir(folder, { recursive: true });
    const path = join(folder, "transaction.json");
    await writeFile(path + ".tmp", JSON.stringify(transaction, null, 2));
    await rename(path + ".tmp", path);
    this.cache.set(transaction.id, transaction);
  }

  transactionFolder(id) {
    if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) {
      throw mutationError("INVALID_TRANSACTION", "事务标识无效");
    }
    const folder = resolve(this.root, id);
    if (!folder.startsWith(this.root)) {
      throw mutationError("UNSAFE_PATH", "事务目录越界");
    }
    return folder;
  }

  ownedPath(id, name) {
    const folder = this.transactionFolder(id);
    const path = resolve(folder, name);
    if (!path.startsWith(folder)) throw mutationError("UNSAFE_PATH", "工作副本路径越界");
    return path;
  }

  projectCopyPath(id, role, sourcePath) {
    const parent = this.ownedPath(id, role);
    return join(parent, basename(sourcePath));
  }

  async propose({ sourcePath, operation: rawOperation }) {
    await this.init();
    if (typeof sourcePath !== "string" || !sourcePath.trim()) {
      throw mutationError("UNSUPPORTED_SOURCE", "请先打开一个本地 .eprj3 文件夹工程");
    }
    const absolute = resolve(sourcePath);
    if (extname(absolute).toLowerCase() !== ".eprj3") {
      throw mutationError("UNSUPPORTED_SOURCE", "当前只支持本地 .eprj3 文件夹工程的受控修改");
    }
    let sourceInfo;
    try {
      sourceInfo = await stat(absolute);
    } catch {
      throw mutationError("SOURCE_NOT_FOUND", "源工程路径不存在");
    }
    if (!sourceInfo.isDirectory()) {
      throw mutationError("UNSUPPORTED_SOURCE", "当前只支持本地 .eprj3 文件夹工程");
    }
    const operation = validateOperation(rawOperation);
    const beforeManifest = await manifestDirectory(absolute);
    const rawSnapshot = await this.adapter.inspectProject(absolute);
    const afterManifest = await manifestDirectory(absolute);
    if (beforeManifest.fingerprint !== afterManifest.fingerprint) {
      throw mutationError("SOURCE_CHANGED", "读取期间源工程发生了变化，请保存后重试");
    }
    const baselineSnapshot = normalizeSnapshot(rawSnapshot);
    if (
      operation.kind === "schematic.setComponentName" &&
      !operation.expected
    ) {
      const matches = targetCandidates(baselineSnapshot, operation);
      if (matches.length === 0) {
        throw mutationError("TARGET_NOT_FOUND", `当前工程中找不到位号 ${operation.ref}`);
      }
      if (matches.length > 1) {
        throw mutationError("TARGET_DUPLICATED", `位号 ${operation.ref} 不唯一，无法安全修改`);
      }
      operation.expected = matches[0].component.name;
      if (operation.expected === operation.value) {
        throw mutationError("NO_CHANGE", "新的器件值与当前值相同");
      }
    }
    const target = planTarget(baselineSnapshot, operation);
    let rawTarget = targetCandidates(baselineSnapshot, operation)[0]?.component;
    if (rawTarget) {
      rawTarget = rawSnapshot[
        operation.kind === "schematic.setComponentName" ? "schematics" : "pcbs"
      ]?.find((doc) => doc.uuid === target.documentUuid)?.components?.find(
        (component) => String(component.ref || "").toUpperCase() === target.ref,
      );
      if (rawTarget?.primitiveId) target.primitiveId = String(rawTarget.primitiveId);
    }
    const timestamp = this.now();
    const transaction = {
      id: this.createId(),
      state: "proposed",
      projectName: baselineSnapshot.project || basename(absolute).replace(/\.eprj3$/i, ""),
      sourcePath: absolute,
      candidatePath: "",
      sourceFingerprint: afterManifest.fingerprint,
      baselineFingerprint: "",
      operation,
      target,
      before: clone(target.before),
      expectedAfter: clone(target.expectedAfter),
      edaVersion: this.adapter.version || "",
      createdAt: timestamp,
      updatedAt: timestamp,
      baselineSnapshot,
      baselineManifest: afterManifest,
    };
    await this.persist(transaction);
    return publicTransaction(transaction);
  }

  async get(id) {
    await this.init();
    if (id === undefined || id === null || id === "") {
      return [...this.cache.values()]
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, 20)
        .map(publicTransaction);
    }
    const transaction = this.cache.get(String(id));
    return transaction ? publicTransaction(transaction) : null;
  }

  async apply(id) {
    await this.init();
    const key = String(id || "");
    if (this.busy.has(key)) throw mutationError("BUSY", "该工程变更正在处理中");
    this.busy.add(key);
    const transaction = this.cache.get(key);
    if (!transaction) {
      this.busy.delete(key);
      throw mutationError("NOT_FOUND", "找不到工程变更计划");
    }
    if (transaction.state !== "proposed") {
      this.busy.delete(key);
      throw mutationError("INVALID_STATE", "该工程变更计划已失效或已经执行");
    }
    const candidateRoot = this.ownedPath(key, "candidate");
    const baselineRoot = this.ownedPath(key, "baseline");
    const candidate = this.projectCopyPath(key, "candidate", transaction.sourcePath);
    const baseline = this.projectCopyPath(key, "baseline", transaction.sourcePath);
    const mark = async (state, extra = {}) => {
      transaction.state = state;
      Object.assign(transaction, extra);
      transaction.updatedAt = this.now();
      await this.persist(transaction);
    };
    try {
      const currentSource = await manifestDirectory(transaction.sourcePath);
      if (currentSource.fingerprint !== transaction.sourceFingerprint) {
        throw mutationError("SOURCE_CHANGED", "源工程已变化，旧计划失效，请重新生成变更计划");
      }
      await mark("copying");
      await rm(candidateRoot, { recursive: true, force: true });
      await rm(baselineRoot, { recursive: true, force: true });
      await copyDirectory(transaction.sourcePath, baseline);
      transaction.baselineManifest = await manifestDirectory(baseline);
      if (transaction.baselineManifest.fingerprint !== transaction.sourceFingerprint) {
        throw mutationError("COPY_MISMATCH", "工作副本复制后校验不一致");
      }
      await copyDirectory(baseline, candidate);
      await mark("applying", {
        candidatePath: candidate,
        baselineFingerprint: transaction.baselineManifest.fingerprint,
      });
      const candidateManifest = await manifestDirectory(candidate);
      if (candidateManifest.fingerprint !== transaction.baselineFingerprint) {
        throw mutationError("COPY_MISMATCH", "候选副本与基线不一致");
      }
      const onSession = async (sessionId) => {
        transaction.edaSessionId = sessionId || "";
        transaction.updatedAt = this.now();
        await this.persist(transaction);
      };
      const rawBefore = await this.adapter.inspectProject(candidate, onSession);
      const beforeSnapshot = normalizeSnapshot(rawBefore);
      const copiedChanges = semanticChanges(transaction.baselineSnapshot, beforeSnapshot);
      if (copiedChanges.length > 0) {
        throw mutationError("COPY_MISMATCH", "候选副本读取结果与源工程基线不一致");
      }
      const currentTarget = planTarget(beforeSnapshot, transaction.operation);
      const rawTarget = rawBefore[
        transaction.operation.kind === "schematic.setComponentName"
          ? "schematics"
          : "pcbs"
      ]
        ?.find((doc) => doc.uuid === currentTarget.documentUuid)
        ?.components?.find(
          (component) =>
            String(component.ref || "").toUpperCase() === currentTarget.ref,
        );
      if (rawTarget?.primitiveId) currentTarget.primitiveId = String(rawTarget.primitiveId);
      transaction.target = currentTarget;
      await mark("applying");
      await this.adapter.applyOperation(
        candidate,
        transaction.operation,
        currentTarget,
        onSession,
      );
      await mark("verifying");
      const reopened = normalizeSnapshot(await this.adapter.inspectProject(candidate, onSession));
      const actualChanges = semanticChanges(beforeSnapshot, reopened);
      const plannedChanges = expectedChanges(currentTarget, transaction.operation);
      if (!sameChanges(actualChanges, plannedChanges)) {
        transaction.reopenedAfter = reopenedTarget(reopened, transaction) || {};
        transaction.semanticDiff = {
          expected: plannedChanges,
          actual: actualChanges,
          unexpected: actualChanges.filter(
            (change) => !plannedChanges.some((planned) => planned.path === change.path),
          ),
        };
        throw mutationError(
          "VERIFY_MISMATCH",
          "保存重开后的工程变化与计划不一致，候选副本已保留供检查",
          transaction.semanticDiff,
        );
      }
      const afterManifest = await manifestDirectory(candidate);
      if (afterManifest.fingerprint === transaction.baselineFingerprint) {
        throw mutationError("NO_FILE_CHANGE", "重新打开后未检测到副本文件变化");
      }
      transaction.reopenedAfter = reopenedTarget(reopened, transaction);
      transaction.semanticDiff = {
        expected: plannedChanges,
        actual: actualChanges,
        unexpected: [],
      };
      transaction.changedFiles = compareManifests(
        transaction.baselineManifest,
        afterManifest,
      );
      transaction.candidateFingerprint = afterManifest.fingerprint;
      await mark("verified");
      return publicTransaction(transaction);
    } catch (error) {
      const normalized =
        error instanceof Error ? error : Error(typeof error === "string" ? error : "工程修改失败");
      transaction.state = "failed";
      transaction.error = {
        code: normalized.code || "APPLY_FAILED",
        message: normalized.message || "工程修改失败",
      };
      transaction.updatedAt = this.now();
      if (transaction.edaSessionId && this.adapter.closeSession) {
        try {
          await this.adapter.closeSession(transaction.edaSessionId);
        } catch {}
        transaction.edaSessionId = "";
      }
      await this.persist(transaction);
      const failure = mutationError(transaction.error.code, transaction.error.message);
      throw failure;
    } finally {
      this.busy.delete(key);
    }
  }

  async rollback(id) {
    await this.init();
    const key = String(id || "");
    if (this.busy.has(key)) throw mutationError("BUSY", "该工程变更正在处理中");
    this.busy.add(key);
    try {
      const transaction = this.cache.get(key);
      if (!transaction) throw mutationError("NOT_FOUND", "找不到工程变更事务");
      if (transaction.state === "proposed" || transaction.state === "discarded") {
        transaction.state = "discarded";
        transaction.candidatePath = "";
        transaction.updatedAt = this.now();
        await rm(this.ownedPath(key, "candidate"), { recursive: true, force: true });
        await this.persist(transaction);
        return publicTransaction(transaction);
      }
      if (!["verified", "failed", "interrupted"].includes(transaction.state)) {
        throw mutationError("INVALID_STATE", "当前事务无需或无法回滚");
      }
      if (transaction.edaSessionId && this.adapter.closeSession) {
        try {
          await this.adapter.closeSession(transaction.edaSessionId);
        } catch {}
        transaction.edaSessionId = "";
      }
      const candidateRoot = this.ownedPath(key, "candidate");
      const baseline = this.projectCopyPath(key, "baseline", transaction.sourcePath);
      const candidate = this.projectCopyPath(key, "candidate", transaction.sourcePath);
      const baselineManifest = await manifestDirectory(baseline);
      await rm(candidateRoot, { recursive: true, force: true });
      await copyDirectory(baseline, candidate);
      const restored = await manifestDirectory(candidate);
      if (restored.fingerprint !== baselineManifest.fingerprint) {
        throw mutationError("ROLLBACK_MISMATCH", "候选副本恢复后与基线不一致");
      }
      transaction.state = "rolledBack";
      transaction.restoredFingerprint = restored.fingerprint;
      transaction.updatedAt = this.now();
      await this.persist(transaction);
      return publicTransaction(transaction);
    } finally {
      this.busy.delete(key);
    }
  }

  async resetForTests() {
    this.cache.clear();
    this.loaded = false;
    await rm(this.root, { recursive: true, force: true });
  }
}

export function mutationSummary(transaction) {
  return transaction ? publicTransaction(transaction) : null;
}

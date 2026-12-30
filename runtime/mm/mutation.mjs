import { createHash, randomUUID } from "node:crypto";
import { enforceLocks } from "./requirement-locks.mjs";
import {compareSnapshots} from "./pcb-review.mjs";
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
export const MAX_CHANGE_SET_OPERATIONS = 8;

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

export function validateOperations(rawOperations) {
  if (!Array.isArray(rawOperations)) {
    throw mutationError("INVALID_OPERATION", "变更操作列表格式无效");
  }
  if (rawOperations.length < 1 || rawOperations.length > MAX_CHANGE_SET_OPERATIONS) {
    throw mutationError(
      "INVALID_OPERATION",
      `一次变更必须包含 1 到 ${MAX_CHANGE_SET_OPERATIONS} 个操作`,
    );
  }
  const operations = rawOperations.map(validateOperation);
  const targets = new Set();
  for (const operation of operations) {
    const key = `${operation.kind}:${operation.ref.toUpperCase()}`;
    if (targets.has(key)) {
      throw mutationError("DUPLICATE_TARGET", "同一变更集中不能重复修改同一个目标");
    }
    targets.add(key);
  }
  return operations;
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
    primitiveId:component.primitiveId || "",
    rotationKnown:component.rotationKnown ?? Number.isFinite(component.rotation),
    pins:component.pins || [],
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
          outline:doc.outline || [],
          ...(doc.hardwarePcb ? {hardwarePcb:doc.hardwarePcb} : {}),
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
        if(type==="pcb"){
          const pins=c=>c.pins.map(([pin,net])=>JSON.stringify([String(pin),String(net??"")])).sort();
          const prev=pins(x),next=pins(y);
          if(JSON.stringify(prev)!==JSON.stringify(next))addChange(changes,base+".pins",prev,next);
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
  const changes = [];
  if (!sameNumber(target.before.x, target.expectedAfter.x)) {
    changes.push({
      path: `pcb.${target.documentUuid}.components.${target.ref}.x`,
      before: target.before.x,
      after: target.expectedAfter.x,
    });
  }
  if (!sameNumber(target.before.y, target.expectedAfter.y)) {
    changes.push({
      path: `pcb.${target.documentUuid}.components.${target.ref}.y`,
      before: target.before.y,
      after: target.expectedAfter.y,
    });
  }
  return changes.sort((x, y) => x.path.localeCompare(y.path));
}

function expectedChangesForSet(targets, operations) {
  return operations
    .flatMap((operation, index) => expectedChanges(targets[index], operation))
    .sort((left, right) => left.path.localeCompare(right.path));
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

function reopenedTarget(snapshot, operation, target) {
  const kind = operation.kind;
  const component = rawComponent(
    snapshot,
    kind,
    target.documentUuid,
    target.ref,
  );
  if (!component) return null;
  return operation.kind === "schematic.setComponentName"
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

function reopenedResults(snapshot, operations, targets) {
  return operations.map((operation, index) => {
    const target = targets[index];
    return {
      index,
      operation: clone(operation),
      target: clone(target),
      before: clone(target.before),
      expectedAfter: clone(target.expectedAfter),
      reopenedAfter: reopenedTarget(snapshot, operation, target),
    };
  });
}

function checkpointIdFor(transactionId) {
  return `cp-${transactionId}`;
}

function checkpointName(transaction) {
  if (transaction.requestedCheckpointName) return transaction.requestedCheckpointName;
  const operationCount = transaction.operations?.length || 1;
  return `变更前基线 · ${transaction.projectName} · ${operationCount} 项`;
}

function publicCheckpoint(transaction) {
  const checkpoint = transaction?.checkpoint;
  if (!checkpoint) return undefined;
  return {
    id: checkpoint.id,
    transactionId: transaction.id,
    name: checkpoint.name,
    projectName: transaction.projectName,
    sourcePath: transaction.sourcePath,
    sourceFingerprint: transaction.sourceFingerprint,
    baselineFingerprint: checkpoint.baselineFingerprint,
    state: checkpoint.state,
    fileCount: checkpoint.fileCount,
    createdAt: checkpoint.createdAt,
    ...(checkpoint.restoredAt ? { restoredAt: checkpoint.restoredAt } : {}),
    ...(checkpoint.restoredFingerprint
      ? { restoredFingerprint: checkpoint.restoredFingerprint }
      : {}),
    ...(checkpoint.restoreCount ? { restoreCount: checkpoint.restoreCount } : {}),
  };
}

function publicTransaction(transaction) {
  const operations = clone(transaction.operations || [transaction.operation]);
  const targets = clone(transaction.targets || [transaction.target]);
  const changes = clone(
    transaction.changes ||
      operations.map((operation, index) => ({
        operation,
        target: targets[index],
        before: targets[index].before,
        expectedAfter: targets[index].expectedAfter,
        ...(transaction.reopenedChanges?.[index]?.reopenedAfter !== undefined
          ? { reopenedAfter: transaction.reopenedChanges[index].reopenedAfter }
          : {}),
      })),
  );
  const firstOperation = operations[0];
  const firstTarget = targets[0];
  return {
    schemaVersion: 2,
    id: transaction.id,
    state: transaction.state,
    projectName: transaction.projectName,
    sourcePath: transaction.sourcePath,
    candidatePath: transaction.state === "proposed" ? "" : transaction.candidatePath,
    decision: transaction.decision || "",
    acceptedPath: transaction.acceptedPath || "",
    sourceFingerprint: transaction.sourceFingerprint,
    baselineFingerprint: transaction.baselineFingerprint || "",
    operations,
    targets,
    changes,
    changeCount: operations.length,
    operation: clone(firstOperation),
    target: clone(firstTarget),
    before: clone(firstTarget.before),
    expectedAfter: clone(firstTarget.expectedAfter),
    ...(transaction.confirmation ? { confirmation: clone(transaction.confirmation) } : {}),
    ...(transaction.checkpoint ? { checkpoint: publicCheckpoint(transaction) } : {}),
    ...(transaction.completedOperations !== undefined
      ? { completedOperations: transaction.completedOperations }
      : {}),
    ...(transaction.partialApplication
      ? { partialApplication: clone(transaction.partialApplication) }
      : {}),
    ...(transaction.reopenedAfter ? { reopenedAfter: clone(transaction.reopenedAfter) } : {}),
    ...(transaction.reopenedChanges
      ? { reopenedChanges: clone(transaction.reopenedChanges) }
      : {}),
    ...(transaction.semanticDiff ? { semanticDiff: clone(transaction.semanticDiff) } : {}),
    ...(transaction.hardwarePcb ? { hardwarePcb: clone(transaction.hardwarePcb) } : {}),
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

  checkLocks(path, operations, before, after) {
    if (this.requirements) enforceLocks(this.requirements(path).items, operations, before, after);
  }

  async recoverLocked(transaction) {
    if (transaction.error?.code !== "LOCK_CONFLICT") return;
    const {id,checkpoint,sourcePath,baselineFingerprint} = transaction;
    let state = "refused";
    try {
      if (checkpoint && transaction.completedOperations > 0) {
        const baseline = this.projectCopyPath(id,"baseline",sourcePath);
        if ((await manifestDirectory(baseline)).fingerprint !== baselineFingerprint)
          throw Error("基线损坏，无法自动恢复");
        const candidate = this.projectCopyPath(id,"candidate",sourcePath);
        await rm(this.ownedPath(id,"candidate"),{recursive:true,force:true});
        await copyDirectory(baseline,candidate);
        if ((await manifestDirectory(candidate)).fingerprint !== baselineFingerprint)
          throw Error("锁定冲突恢复校验失败");
        transaction.completedOperations=0;
        delete transaction.partialApplication;
        transaction.state="rolledBack";
        transaction.restoredFingerprint=baselineFingerprint;
        checkpoint.restoreCount=(checkpoint.restoreCount||0)+1;
        checkpoint.restoredAt=this.now();
        state="rolledBack";
      }
    } catch (error) {
      transaction.error.message += "；" + error.message;
      state="failed";
    }
    await this.persist(transaction);
    await this.audit?.append({type:"requirements.lockConflict",transactionId:id,state,
      message:transaction.error.message,details:{checkpointId:checkpoint?.id}});
  }

  async propose({
    sourcePath,
    operation: rawOperation,
    operations: rawOperations,
    checkpointName: rawCheckpointName,
  }) {
    await this.init();
    if (rawOperation !== undefined && rawOperations !== undefined) {
      throw mutationError("INVALID_OPERATION", "单操作与多操作字段不能同时提供");
    }
    let requestedCheckpointName = "";
    if (rawCheckpointName !== undefined) {
      if (typeof rawCheckpointName !== "string" || rawCheckpointName.trim().length > 200) {
        throw mutationError("INVALID_VALUE", "检查点名称必须是不超过 200 个字符的文本");
      }
      requestedCheckpointName = rawCheckpointName.trim();
    }
    const operations = validateOperations(
      rawOperations !== undefined
        ? rawOperations
        : rawOperation !== undefined
          ? [rawOperation]
          : [],
    );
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
    const beforeManifest = await manifestDirectory(absolute);
    const rawSnapshot = await this.adapter.inspectProject(absolute);
    const afterManifest = await manifestDirectory(absolute);
    if (beforeManifest.fingerprint !== afterManifest.fingerprint) {
      throw mutationError("SOURCE_CHANGED", "读取期间源工程发生了变化，请保存后重试");
    }
    const baselineSnapshot = normalizeSnapshot(rawSnapshot);
    this.checkLocks(absolute,operations,baselineSnapshot);
    const targets = [];
    for (const operation of operations) {
      if (operation.kind === "schematic.setComponentName" && !operation.expected) {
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
      const rawTarget = rawSnapshot[
        operation.kind === "schematic.setComponentName" ? "schematics" : "pcbs"
      ]
        ?.find((doc) => doc.uuid === target.documentUuid)
        ?.components?.find(
          (component) => String(component.ref || "").toUpperCase() === target.ref,
        );
      if (rawTarget?.primitiveId) target.primitiveId = String(rawTarget.primitiveId);
      targets.push(target);
    }
    const plannedChanges = expectedChangesForSet(targets, operations);
    const timestamp = this.now();
    const transaction = {
      id: this.createId(),
      state: "proposed",
      projectName: baselineSnapshot.project || basename(absolute).replace(/\.eprj3$/i, ""),
      sourcePath: absolute,
      candidatePath: "",
      sourceFingerprint: afterManifest.fingerprint,
      baselineFingerprint: "",
      operations,
      targets,
      operation: clone(operations[0]),
      target: clone(targets[0]),
      before: clone(targets[0].before),
      expectedAfter: clone(targets[0].expectedAfter),
      plannedChanges,
      requestedCheckpointName,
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

  async checkpointAvailability(transaction) {
    if (!transaction?.checkpoint || !transaction.baselineFingerprint) return null;
    try {
      const baseline = this.projectCopyPath(transaction.id, "baseline", transaction.sourcePath);
      const info = await stat(baseline);
      if (!info.isDirectory()) return { ...publicCheckpoint(transaction), state: "missing" };
      return publicCheckpoint(transaction);
    } catch {
      return { ...publicCheckpoint(transaction), state: "missing" };
    }
  }

  async railTransactions(sourcePath) {
    if (!sourcePath) return [];
    await this.init();
    const key = resolve(sourcePath).toLowerCase();
    return [...this.cache.values()]
      .filter(item => item.sourcePath && resolve(item.sourcePath).toLowerCase() === key)
      .sort((a,b) => b.updatedAt - a.updatedAt)
      .map(item => ({ id:item.id, state:item.state, projectName:item.projectName,
        candidatePath:item.candidatePath, checkpoint:publicCheckpoint(item),
        updatedAt:item.updatedAt, error:item.error, changeCount:item.operations?.length || 1 }));
  }

  async listCheckpoints({ limit = 100, offset = 0 } = {}) {
    await this.init();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 512) {
      throw mutationError("INVALID_ARGUMENT", "检查点数量必须是 1 到 512 的整数");
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw mutationError("INVALID_ARGUMENT", "检查点偏移量必须是非负整数");
    }
    const transactions = [...this.cache.values()]
      .filter((transaction) => transaction.checkpoint)
      .sort((left, right) => right.checkpoint.createdAt - left.checkpoint.createdAt);
    const page = transactions.slice(offset, offset + limit);
    const checkpoints = [];
    for (const transaction of page) {
      const checkpoint = await this.checkpointAvailability(transaction);
      if (checkpoint) checkpoints.push(checkpoint);
    }
    return checkpoints;
  }

  async getCheckpoint(id) {
    await this.init();
    const key = String(id || "");
    const transaction = [...this.cache.values()].find(
      (item) => item.checkpoint?.id === key,
    );
    return transaction ? this.checkpointAvailability(transaction) : null;
  }

  async diff(id) {
    await this.init();
    const transaction = this.cache.get(String(id || ""));
    if (!transaction) throw mutationError("NOT_FOUND", "找不到工程变更事务");
    const expected = transaction.semanticDiff?.expected || transaction.plannedChanges || [];
    const actual = transaction.semanticDiff?.actual || [];
    return {
      transactionId: transaction.id,
      projectName: transaction.projectName,
      state: transaction.state,
      expected: clone(expected),
      actual: clone(actual),
      unexpected: clone(transaction.semanticDiff?.unexpected || []),
      matched: transaction.semanticDiff?.matched === true,
      hardwarePcb: clone(transaction.hardwarePcb ?? []),
      ...(transaction.changedFiles ? { changedFiles: [...transaction.changedFiles] } : {}),
    };
  }

  async restoreCheckpoint(id) {
    await this.init();
    const checkpointId = String(id || "");
    const transaction = [...this.cache.values()].find(
      (item) => item.checkpoint?.id === checkpointId,
    );
    if (!transaction || !transaction.checkpoint) {
      throw mutationError("NOT_FOUND", "找不到工程检查点");
    }
    const restored = await this.restoreTransaction(transaction, {
      allowDiscard: false,
      checkpointId,
    });
    return {
      checkpoint: await this.checkpointAvailability(transaction),
      transaction: restored,
    };
  }

  async apply(id, options = {}) {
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
    const operations = Array.isArray(transaction.operations)
      ? transaction.operations
      : [transaction.operation];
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
    const signal = options.signal;
    const total = operations.length;
    const report = async (stage, completed, message) => {
      if (typeof options.onProgress !== "function") return;
      await options.onProgress({
        stage,
        completed,
        total,
        message,
        transactionId: transaction.id,
      });
    };
    const ensureActive = () => {
      if (signal?.aborted) throw mutationError("CANCELLED", "任务已取消，停止后续阶段");
    };
    try {
      await report("checking-source", 0, "正在核对源工程指纹");
      ensureActive();
      const currentSource = await manifestDirectory(transaction.sourcePath);
      if (currentSource.fingerprint !== transaction.sourceFingerprint) {
        throw mutationError("SOURCE_CHANGED", "源工程已变化，旧计划失效，请重新生成变更计划");
      }
      await mark("copying");
      this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot);
      await report("copying", 0, "正在创建基线与候选副本");
      ensureActive();
      await rm(candidateRoot, { recursive: true, force: true });
      await rm(baselineRoot, { recursive: true, force: true });
      await copyDirectory(transaction.sourcePath, baseline);
      transaction.baselineManifest = await manifestDirectory(baseline);
      if (transaction.baselineManifest.fingerprint !== transaction.sourceFingerprint) {
        throw mutationError("COPY_MISMATCH", "工作副本复制后校验不一致");
      }
      const checkpointTimestamp = this.now();
      transaction.checkpoint = {
        id: checkpointIdFor(transaction.id),
        name: checkpointName(transaction),
        state: "available",
        baselineFingerprint: transaction.baselineManifest.fingerprint,
        fileCount: transaction.baselineManifest.files.length,
        createdAt: checkpointTimestamp,
      };
      transaction.baselineFingerprint = transaction.baselineManifest.fingerprint;
      await this.persist(transaction);
      await report("checkpoint", 0, "工程检查点已建立");
      ensureActive();
      await copyDirectory(baseline, candidate);
      await mark("applying", {
        candidatePath: candidate,
        baselineFingerprint: transaction.baselineManifest.fingerprint,
        confirmation: {
          confirmedAt: this.now(),
          confirmedBy: "local-user",
        },
        completedOperations: 0,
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
      this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot,beforeSnapshot);
      const copiedChanges = semanticChanges(transaction.baselineSnapshot, beforeSnapshot);
      if (copiedChanges.length > 0) {
        throw mutationError("COPY_MISMATCH", "候选副本读取结果与源工程基线不一致");
      }
      const currentTargets = operations.map((operation) => {
        const currentTarget = planTarget(beforeSnapshot, operation);
        const rawTarget = rawBefore[
          operation.kind === "schematic.setComponentName" ? "schematics" : "pcbs"
        ]
          ?.find((doc) => doc.uuid === currentTarget.documentUuid)
          ?.components?.find(
            (component) =>
              String(component.ref || "").toUpperCase() === currentTarget.ref,
          );
        if (rawTarget?.primitiveId) currentTarget.primitiveId = String(rawTarget.primitiveId);
        return currentTarget;
      });
      transaction.targets = currentTargets;
      transaction.target = clone(currentTargets[0]);
      transaction.before = clone(currentTargets[0].before);
      transaction.expectedAfter = clone(currentTargets[0].expectedAfter);
      await mark("applying");
      for (let index = 0; index < operations.length; index++) {
        ensureActive();
        await report("applying", index, `正在执行第 ${index + 1} / ${total} 项`);
        this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot);
        await this.adapter.applyOperation(
          candidate,
          operations[index],
          currentTargets[index],
          onSession,
        );
        transaction.completedOperations = index + 1;
        transaction.updatedAt = this.now();
        await this.persist(transaction);
        await report("applying", index + 1, `第 ${index + 1} / ${total} 项已保存`);
      }
      ensureActive();
      await mark("verifying");
      await report("verifying", total, "正在重新打开候选工程并核对语义差异");
      const reopenedSnapshot = normalizeSnapshot(
        await this.adapter.inspectProject(candidate, onSession),
      );
      this.checkLocks(transaction.sourcePath,operations,beforeSnapshot,reopenedSnapshot);
      transaction.hardwarePcb=compareSnapshots(beforeSnapshot,reopenedSnapshot);
      const actualChanges = semanticChanges(beforeSnapshot, reopenedSnapshot);
      const plannedChanges = expectedChangesForSet(currentTargets, operations);
      const reopenedItems = reopenedResults(reopenedSnapshot, operations, currentTargets);
      transaction.reopenedChanges = reopenedItems;
      transaction.reopenedAfter =
        operations.length === 1 ? reopenedItems[0]?.reopenedAfter || {} : undefined;
      if (!sameChanges(actualChanges, plannedChanges)) {
        transaction.semanticDiff = {
          expected: plannedChanges,
          actual: actualChanges,
          unexpected: actualChanges.filter(
            (change) => !plannedChanges.some((planned) => planned.path === change.path),
          ),
          matched: false,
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
      transaction.semanticDiff = {
        expected: plannedChanges,
        actual: actualChanges,
        unexpected: [],
        matched: true,
      };
      transaction.changedFiles = compareManifests(
        transaction.baselineManifest,
        afterManifest,
      );
      transaction.candidateFingerprint = afterManifest.fingerprint;
      delete transaction.error;
      delete transaction.partialApplication;
      await mark("verified");
      await report("verified", total, "候选工程已验证，原工程保持不变");
      return publicTransaction(transaction);
    } catch (error) {
      const normalized =
        error instanceof Error ? error : Error(typeof error === "string" ? error : "工程修改失败");
      transaction.state = "failed";
      transaction.error = {
        code: normalized.code || "APPLY_FAILED",
        message: normalized.message || "工程修改失败",
      };
      if (Number(transaction.completedOperations) > 0) {
        transaction.partialApplication = {
          completed: Number(transaction.completedOperations),
          total: operations.length,
        };
      }
      transaction.updatedAt = this.now();
      if (transaction.edaSessionId && this.adapter.closeSession) {
        try {
          await this.adapter.closeSession(transaction.edaSessionId);
        } catch {}
        transaction.edaSessionId = "";
      }
      await this.persist(transaction);
      await this.recoverLocked(transaction);
      const failure = mutationError(transaction.error.code, transaction.error.message);
      throw failure;
    } finally {
      this.busy.delete(key);
    }
  }

  async resume(id, options = {}) {
    await this.init();
    const key = String(id || "");
    if (this.busy.has(key)) throw mutationError("BUSY", "该工程变更正在处理中");
    this.busy.add(key);
    const transaction = this.cache.get(key);
    if (!transaction) {
      this.busy.delete(key);
      throw mutationError("NOT_FOUND", "找不到工程变更事务");
    }
    const operations = Array.isArray(transaction.operations)
      ? transaction.operations
      : [transaction.operation];
    const targets = Array.isArray(transaction.targets)
      ? transaction.targets
      : [transaction.target];
    if (
      !["failed", "interrupted"].includes(transaction.state) ||
      !transaction.checkpoint ||
      targets.length !== operations.length
    ) {
      this.busy.delete(key);
      throw mutationError("NOT_RESUMABLE", "当前变更事务没有可继续的检查点和操作进度");
    }
    const candidateRoot = this.ownedPath(key, "candidate");
    const baseline = this.projectCopyPath(key, "baseline", transaction.sourcePath);
    const candidate = this.projectCopyPath(key, "candidate", transaction.sourcePath);
    const signal = options.signal;
    const total = operations.length;
    const report = async (stage, completed, message) => {
      if (typeof options.onProgress !== "function") return;
      await options.onProgress({
        stage,
        completed,
        total,
        message,
        transactionId: transaction.id,
      });
    };
    const ensureActive = () => {
      if (signal?.aborted) throw mutationError("CANCELLED", "任务已取消，停止后续阶段");
    };
    const mark = async (state, extra = {}) => {
      transaction.state = state;
      Object.assign(transaction, extra);
      transaction.updatedAt = this.now();
      await this.persist(transaction);
    };
    try {
      await report("checking-source", 0, "正在核对可继续的已完成操作");
      ensureActive();
      const currentSource = await manifestDirectory(transaction.sourcePath);
      if (currentSource.fingerprint !== transaction.sourceFingerprint) {
        throw mutationError("SOURCE_CHANGED", "源工程已变化，旧检查点不能继续应用");
      }
      const baselineManifest = await manifestDirectory(baseline);
      if (baselineManifest.fingerprint !== transaction.baselineFingerprint) {
        throw mutationError("CHECKPOINT_CORRUPTED", "变更前基线指纹不一致，拒绝继续");
      }
      const completed = Math.max(
        0,
        Math.min(total, Number(transaction.completedOperations) || 0),
      );
      let candidateExists = true;
      try {
        candidateExists = (await stat(candidate)).isDirectory();
      } catch {
        candidateExists = false;
      }
      if (!candidateExists) {
        if (completed > 0) {
          throw mutationError("RESUME_STATE_MISSING", "已完成操作的候选副本缺失，不能安全继续");
        }
        await rm(candidateRoot, { recursive: true, force: true });
        await copyDirectory(baseline, candidate);
      }
      await mark("applying", {
        candidatePath: candidate,
        baselineFingerprint: baselineManifest.fingerprint,
        confirmation: transaction.confirmation || {
          confirmedAt: this.now(),
          confirmedBy: "local-user",
        },
        completedOperations: completed,
        resumedAt: this.now(),
        resumeCount: Number(transaction.resumeCount || 0) + 1,
      });
      const onSession = async (sessionId) => {
        transaction.edaSessionId = sessionId || "";
        transaction.updatedAt = this.now();
        await this.persist(transaction);
      };
      ensureActive();
      const currentSnapshot = normalizeSnapshot(
        await this.adapter.inspectProject(candidate, onSession),
      );
      this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot,currentSnapshot);
      const completedActual = semanticChanges(
        transaction.baselineSnapshot,
        currentSnapshot,
      );
      const completedExpected = expectedChangesForSet(
        targets.slice(0, completed),
        operations.slice(0, completed),
      );
      if (!sameChanges(completedActual, completedExpected)) {
        throw mutationError(
          "RESUME_STATE_MISMATCH",
          "候选副本与已完成操作进度不一致，拒绝继续或重复执行已完成副作用",
        );
      }
      await report("applying", completed, `从第 ${completed + 1} 项继续`);
      for (let index = completed; index < operations.length; index++) {
        ensureActive();
        await report("applying", index, `正在执行第 ${index + 1} / ${total} 项`);
        this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot);
        await this.adapter.applyOperation(
          candidate,
          operations[index],
          targets[index],
          onSession,
        );
        transaction.completedOperations = index + 1;
        transaction.updatedAt = this.now();
        await this.persist(transaction);
        await report("applying", index + 1, `第 ${index + 1} / ${total} 项已保存`);
      }
      ensureActive();
      await mark("verifying");
      await report("verifying", total, "正在重新打开候选工程并核对全部语义差异");
      const reopenedSnapshot = normalizeSnapshot(
        await this.adapter.inspectProject(candidate, onSession),
      );
      this.checkLocks(transaction.sourcePath,operations,transaction.baselineSnapshot,reopenedSnapshot);
      transaction.hardwarePcb=compareSnapshots(transaction.baselineSnapshot,reopenedSnapshot);
      const actualChanges = semanticChanges(
        transaction.baselineSnapshot,
        reopenedSnapshot,
      );
      const plannedChanges = expectedChangesForSet(targets, operations);
      const reopenedItems = reopenedResults(reopenedSnapshot, operations, targets);
      transaction.reopenedChanges = reopenedItems;
      transaction.reopenedAfter =
        operations.length === 1 ? reopenedItems[0]?.reopenedAfter || {} : undefined;
      if (!sameChanges(actualChanges, plannedChanges)) {
        transaction.semanticDiff = {
          expected: plannedChanges,
          actual: actualChanges,
          unexpected: actualChanges.filter(
            (change) => !plannedChanges.some((planned) => planned.path === change.path),
          ),
          matched: false,
        };
        throw mutationError(
          "VERIFY_MISMATCH",
          "继续执行并重开后，工程变化与总计划不一致",
          transaction.semanticDiff,
        );
      }
      const afterManifest = await manifestDirectory(candidate);
      if (afterManifest.fingerprint === transaction.baselineFingerprint) {
        throw mutationError("NO_FILE_CHANGE", "重新打开后未检测到候选文件变化");
      }
      transaction.semanticDiff = {
        expected: plannedChanges,
        actual: actualChanges,
        unexpected: [],
        matched: true,
      };
      transaction.changedFiles = compareManifests(
        transaction.baselineManifest,
        afterManifest,
      );
      transaction.candidateFingerprint = afterManifest.fingerprint;
      delete transaction.error;
      delete transaction.partialApplication;
      await mark("verified");
      await report("verified", total, "继续执行完成，候选工程已验证");
      return publicTransaction(transaction);
    } catch (error) {
      const normalized =
        error instanceof Error ? error : Error(typeof error === "string" ? error : "继续执行失败");
      transaction.state = "failed";
      transaction.error = {
        code: normalized.code || "RESUME_FAILED",
        message: normalized.message || "继续执行失败",
      };
      if (Number(transaction.completedOperations) > 0) {
        transaction.partialApplication = {
          completed: Number(transaction.completedOperations),
          total,
        };
      }
      transaction.updatedAt = this.now();
      if (transaction.edaSessionId && this.adapter.closeSession) {
        try {
          await this.adapter.closeSession(transaction.edaSessionId);
        } catch {}
        transaction.edaSessionId = "";
      }
      await this.persist(transaction);
      await this.recoverLocked(transaction);
      throw mutationError(transaction.error.code, transaction.error.message);
    } finally {
      this.busy.delete(key);
    }
  }

  async restoreTransaction(transaction, { allowDiscard = false, checkpointId = "" } = {}) {
    const key = transaction.id;
    if (this.busy.has(key)) throw mutationError("BUSY", "该工程变更正在处理中");
    this.busy.add(key);
    try {
      if (transaction.state === "proposed" || transaction.state === "discarded") {
        if (!allowDiscard) {
          throw mutationError("CHECKPOINT_UNAVAILABLE", "该事务尚未创建可恢复基线");
        }
        transaction.state = "discarded";
        transaction.candidatePath = "";
        transaction.updatedAt = this.now();
        await rm(this.ownedPath(key, "candidate"), { recursive: true, force: true });
        await this.persist(transaction);
        return publicTransaction(transaction);
      }
      if (!transaction.checkpoint && allowDiscard) {
        transaction.state = "discarded";
        transaction.candidatePath = "";
        transaction.updatedAt = this.now();
        await rm(this.ownedPath(key, "candidate"), { recursive: true, force: true });
        await rm(this.ownedPath(key, "baseline"), { recursive: true, force: true });
        await this.persist(transaction);
        return publicTransaction(transaction);
      }
      if (!["verified", "failed", "interrupted", "rolledBack"].includes(transaction.state)) {
        throw mutationError("INVALID_STATE", "当前事务无需或无法回滚");
      }
      if (!transaction.checkpoint && checkpointId) {
        throw mutationError("CHECKPOINT_UNAVAILABLE", "事务没有可恢复的工程检查点");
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
      let baselineManifest;
      try {
        baselineManifest = await manifestDirectory(baseline);
      } catch {
        throw mutationError("CHECKPOINT_UNAVAILABLE", "工程检查点基线副本不可用");
      }
      if (
        transaction.baselineFingerprint &&
        baselineManifest.fingerprint !== transaction.baselineFingerprint
      ) {
        throw mutationError("CHECKPOINT_CORRUPTED", "工程检查点基线指纹不一致，拒绝恢复");
      }
      await rm(candidateRoot, { recursive: true, force: true });
      await copyDirectory(baseline, candidate);
      const restored = await manifestDirectory(candidate);
      if (restored.fingerprint !== baselineManifest.fingerprint) {
        throw mutationError("ROLLBACK_MISMATCH", "候选副本恢复后与基线不一致");
      }
      transaction.state = "rolledBack";
      transaction.restoredFingerprint = restored.fingerprint;
      if (transaction.checkpoint) {
        transaction.checkpoint = {
          ...transaction.checkpoint,
          state: "available",
          restoredAt: this.now(),
          restoredFingerprint: restored.fingerprint,
          restoreCount: Number(transaction.checkpoint.restoreCount || 0) + 1,
        };
      }
      transaction.updatedAt = this.now();
      await this.persist(transaction);
      return publicTransaction(transaction);
    } finally {
      this.busy.delete(key);
    }
  }

  async decide(id, decision, currentPath, activate, requirementsId) {
    await this.init();
    const item = this.cache.get(id);
    if (!item || item.state !== "verified" || !["accept", "discard"].includes(decision))
      throw mutationError("INVALID_STATE", "只能处理已验证的候选版本");
    if (this.busy.has(id)) throw mutationError("BUSY", "版本切换进行中");
    if (item.decision && item.decision !== decision)
      throw mutationError("INVALID_STATE", "候选版本已处理");
    const check = () => {
      const selected = currentPath();
      if (!selected || ![item.sourcePath, item.candidatePath, item.acceptedPath].some(
        path => path && resolve(path).toLowerCase() === resolve(selected).toLowerCase()))
        throw mutationError("STALE_PROJECT", "请切回这个变更对应的工程");
    };
    check();
    this.busy.add(id);
    try {
      let path = item.sourcePath;
      if (decision === "accept") {
        this.checkLocks(item.sourcePath,item.operations || [item.operation],item.baselineSnapshot);
        if ((await manifestDirectory(path)).fingerprint !== item.sourceFingerprint)
          throw mutationError("SOURCE_CHANGED", "原工程已变化，请重新生成提案");
        path = this.projectCopyPath(id, "accepted", item.sourcePath);
        if (!item.acceptedPath) {
          const candidate = this.projectCopyPath(id, "candidate", item.sourcePath);
          if ((await manifestDirectory(candidate)).fingerprint !== item.candidateFingerprint)
            throw mutationError("CANDIDATE_CHANGED", "候选内容已变化，请重新验证");
          const stage = this.ownedPath(id, "accept-" + randomUUID());
          try {
            await copyDirectory(candidate, join(stage, basename(path)));
            if ((await manifestDirectory(join(stage, basename(path)))).fingerprint !== item.candidateFingerprint)
              throw mutationError("COPY_MISMATCH", "候选复制校验失败");
            check();
            await rename(stage, this.ownedPath(id, "accepted")).catch(error => {
              if (!["EEXIST", "ENOTEMPTY", "EPERM"].includes(error.code)) throw error;
            });
          } finally {
            await rm(stage, {recursive:true, force:true});
          }
        }
        if ((await manifestDirectory(path)).fingerprint !== item.candidateFingerprint)
          throw mutationError("COPY_MISMATCH", "已保存版本与验证结果不一致");
      }
      check();
      const opened = await activate(path);
      if (!currentPath() || resolve(currentPath()).toLowerCase() !== resolve(path).toLowerCase())
        throw mutationError("STALE_PROJECT", "未能切换到目标版本");
      await this.persist({...item, decision, requirementsId: item.requirementsId || requirementsId,
        acceptedPath: decision === "accept" ? path : "", updatedAt:this.now()});
      return {...opened, path, workspacePath:path, decision, versionId:decision === "accept" ? id : ""};
    } finally {
      this.busy.delete(id);
    }
  }

  async rollback(id) {
    await this.init();
    const key = String(id || "");
    const transaction = this.cache.get(key);
    if (!transaction) throw mutationError("NOT_FOUND", "找不到工程变更事务");
    return this.restoreTransaction(transaction, { allowDiscard: true });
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

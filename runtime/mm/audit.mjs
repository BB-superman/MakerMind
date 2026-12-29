import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const ALLOWED_DETAIL_KEYS = new Set([
  "attempt",
  "projectId",
  "versionId",
  "checkpointId",
  "completed",
  "errorCode",
  "mode",
  "operationCount",
  "total",
]);

function cleanText(value, max = 300) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function sanitizeDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return undefined;
  const output = {};
  for (const [key, value] of Object.entries(details)) {
    if (!ALLOWED_DETAIL_KEYS.has(key)) continue;
    if (typeof value === "string") output[key] = cleanText(value, 120);
    else if (typeof value === "number" && Number.isFinite(value)) output[key] = value;
    else if (typeof value === "boolean") output[key] = value;
  }
  return Object.keys(output).length ? output : undefined;
}

export class AuditLog {
  constructor({ directory, now = Date.now, createId = randomUUID, limit = 2000 }) {
    this.directory = resolve(directory);
    this.now = now;
    this.createId = createId;
    this.limit = limit;
    this.events = [];
    this.loaded = false;
    this.tail = Promise.resolve();
  }

  file() {
    return join(this.directory, "events.json");
  }

  async init() {
    if (this.loaded) return;
    await mkdir(this.directory, { recursive: true });
    try {
      const raw = JSON.parse(await readFile(this.file(), "utf8"));
      if (Array.isArray(raw)) this.events = raw.slice(-this.limit);
    } catch {
      this.events = [];
    }
    this.loaded = true;
  }

  async append(input) {
    await this.init();
    const event = {
      schemaVersion: 1,
      id: this.createId(),
      timestamp: this.now(),
      type: cleanText(input?.type, 80),
      ...(input?.taskId ? { taskId: cleanText(input.taskId, 80) } : {}),
      ...(input?.transactionId
        ? { transactionId: cleanText(input.transactionId, 80) }
        : {}),
      ...(input?.projectName ? { projectName: cleanText(input.projectName, 120) } : {}),
      ...(input?.state ? { state: cleanText(input.state, 40) } : {}),
      ...(input?.stage ? { stage: cleanText(input.stage, 80) } : {}),
      ...(input?.message ? { message: cleanText(input.message) } : {}),
      ...(sanitizeDetails(input?.details)
        ? { details: sanitizeDetails(input.details) }
        : {}),
    };
    if (!event.type) throw Error("审计事件类型不能为空");
    const operation = this.tail.then(async () => {
      this.events.push(event);
      if (this.events.length > this.limit) {
        this.events = this.events.slice(-this.limit);
      }
      const path = this.file();
      await writeFile(path + ".tmp", JSON.stringify(this.events, null, 2));
      await rename(path + ".tmp", path);
      return event;
    });
    this.tail = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  async list({ limit = 100, offset = 0, type = "", taskId = "", transactionId = "" } = {}) {
    await this.init();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 512) {
      throw Error("审计事件数量必须是 1 到 512 的整数");
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw Error("审计事件偏移量必须是非负整数");
    }
    const filtered = this.events
      .filter((event) => !type || event.type === type)
      .filter((event) => !taskId || event.taskId === taskId)
      .filter((event) => !transactionId || event.transactionId === transactionId);
    const end = Math.max(0, filtered.length - offset);
    return filtered.slice(Math.max(0, end - limit), end);
  }
}

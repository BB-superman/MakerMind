import { randomUUID } from "node:crypto";
import { PlanRunner } from "./plan-runner.mjs";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export const TASK_STATES = [
  "queued",
  "running",
  "cancelling",
  "cancelled",
  "completed",
  "failed",
  "interrupted",
];

const ACTIVE_STATES = new Set(["queued", "running", "cancelling"]);
const RESUMABLE_STATES = new Set(["failed", "cancelled", "interrupted"]);

function taskError(code, message) {
  const error = Error(message);
  error.code = code;
  return error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function cleanError(error) {
  return {
    code: String(error?.code || "TASK_FAILED").slice(0, 80),
    message: String(error?.message || error || "任务失败")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 500),
  };
}

function progressPercent(stage, completed, total) {
  const safeTotal = Math.max(1, Number(total) || 1);
  const safeCompleted = Math.max(0, Math.min(safeTotal, Number(completed) || 0));
  const ratio = safeCompleted / safeTotal;
  if (stage === "verifying") return Math.max(90, Math.round(85 + ratio * 10));
  if (stage === "verified" || stage === "completed") return 100;
  if (stage === "copying" || stage === "checkpoint") return 8;
  if (stage === "checking-source") return 3;
  return Math.min(85, Math.round(15 + ratio * 70));
}

export class TaskManager {
  attachPlans(services) {
    this.plans = new PlanRunner({...services,root:join(this.root,"development"),audit:this.audit});
    return this.plans;
  }
  constructor({ root, mutations, audit, now = Date.now, createId = randomUUID }) {
    this.root = resolve(root);
    this.mutations = mutations;
    this.audit = audit;
    this.now = now;
    this.createId = createId;
    this.tasks = new Map();
    this.active = new Map();
    this.pendingWrites = new Map();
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
      const path = join(this.root, entry.name, "task.json");
      try {
        const task = JSON.parse(await readFile(path, "utf8"));
        if (task?.id !== entry.name || !TASK_STATES.includes(task.state)) continue;
        if (ACTIVE_STATES.has(task.state)) {
          task.state = "interrupted";
          task.stage = "interrupted";
          task.error = {
            code: "INTERRUPTED",
            message: "任务在完成前中断，不会自动重跑；请检查后继续或恢复检查点",
          };
          task.completedAt = this.now();
          task.updatedAt = this.now();
          task.resumable = await this.canResumeTask(task);
          await this.persist(task);
          await this.recordAudit("task.interrupted", task, {
            details: {
              errorCode: "INTERRUPTED",
              completed: task.progress?.completed,
              total: task.progress?.total,
            },
          });
        }
        this.tasks.set(task.id, task);
      } catch {}
    }
    this.loaded = true;
  }

  taskFolder(id) {
    if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) {
      throw taskError("INVALID_TASK", "任务标识无效");
    }
    const folder = resolve(this.root, id);
    if (!folder.startsWith(this.root)) throw taskError("UNSAFE_PATH", "任务目录越界");
    return folder;
  }

  async persist(task) {
    const previous=this.pendingWrites.get(task.id)??Promise.resolve();
    const write=previous.catch(()=>{}).then(()=>this.writeTask(task));
    this.pendingWrites.set(task.id,write);
    try{await write}finally{
      if(this.pendingWrites.get(task.id)===write)this.pendingWrites.delete(task.id);
    }
  }

  async writeTask(task) {
    const folder = this.taskFolder(task.id);
    await mkdir(folder, { recursive: true });
    const path = join(folder, "task.json");
    await writeFile(path + ".tmp", JSON.stringify(task, null, 2));
    await rename(path + ".tmp", path);
    this.tasks.set(task.id, task);
    this.onPersist?.();
  }

  async recordAudit(type, task, extra = {}) {
    await this.audit?.append?.({
      type,
      taskId: task.id,
      transactionId: task.transactionId,
      projectName: task.projectName,
      state: task.state,
      stage: task.stage,
      message: extra.message,
      details: {
        checkpointId: task.resultRef?.checkpointId,
        completed: task.progress?.completed,
        total: task.progress?.total,
        errorCode: task.error?.code,
        attempt: task.attempts,
        ...extra.details,
      },
    });
  }

  async startClimate({id,scope,planId,projectName}) {
    await this.init();
    const now=this.now();
    const task={id,transactionId:id,kind:"climate-build",scope,planId,projectName,
      title:"C3 组合板生成与复核",state:"queued",stage:"queued",attempts:0,
      progress:{completed:0,total:5,percent:0,message:"等待生成",updatedAt:now},
      createdAt:now,updatedAt:now};
    await this.persist(task);
    await this.recordAudit("task.created",task);
    this.dispatch(task,"apply","initial");
    return this.publicTask(task);
  }

  async canResumeTask(task) {
    if(task?.kind==="climate-build")return !!task.scope&&!!task.planId;
    if (!task?.transactionId || !this.mutations?.get) return false;
    try {
      const transaction = await this.mutations.get(task.transactionId);
      return Boolean(
        transaction?.checkpoint &&
          ["failed", "interrupted"].includes(transaction.state),
      );
    } catch {
      return false;
    }
  }

  publicTask(task) {
    const active = ACTIVE_STATES.has(task.state);
    const resumable = Boolean(task.resumable && RESUMABLE_STATES.has(task.state));
    return {
      schemaVersion: 1,
      id: task.id,
      kind: task.kind,
      title: task.title,
      transactionId: task.transactionId,
      projectName: task.projectName,
      state: task.state,
      stage: task.stage,
      progress: clone(task.progress),
      attempts: task.attempts,
      resumeCount: task.resumeCount || 0,
      retryCount: task.retryCount || 0,
      reapplyCount: task.reapplyCount || 0,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      ...(task.startedAt ? { startedAt: task.startedAt } : {}),
      ...(task.completedAt ? { completedAt: task.completedAt } : {}),
      ...(task.error ? { error: clone(task.error) } : {}),
      ...(task.resultRef ? { resultRef: clone(task.resultRef) } : {}),
      canCancel: active,
      canResume: resumable,
      canRetry: resumable,
      canReapply: task.kind!=="climate-build" && (task.state === "completed" || resumable),
    };
  }

  async startChangeSetApply(transactionId) {
    await this.init();
    const id = String(transactionId || "");
    const transaction = await this.mutations.get(id);
    if (!transaction) throw taskError("NOT_FOUND", "找不到待应用的工程变更");
    const existing = [...this.tasks.values()].find(
      (task) => task.transactionId === id && ACTIVE_STATES.has(task.state),
    );
    if (existing) throw taskError("BUSY", "该工程变更已有任务正在执行");
    if (transaction.state !== "proposed") {
      throw taskError("INVALID_STATE", "该工程变更计划已失效或已经执行");
    }
    const timestamp = this.now();
    const task = {
      id: this.createId(),
      kind: "change-set-apply",
      title: `应用 ${transaction.changeCount || 1} 项工程变更`,
      transactionId: id,
      projectName: transaction.projectName,
      state: "queued",
      stage: "queued",
      progress: {
        completed: 0,
        total: transaction.changeCount || transaction.operations?.length || 1,
        percent: 0,
        message: "等待开始",
        updatedAt: timestamp,
      },
      attempts: 0,
      resumeCount: 0,
      retryCount: 0,
      reapplyCount: 0,
      resumable: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.persist(task);
    await this.recordAudit("task.created", task);
    this.dispatch(task, "apply", "initial");
    return this.publicTask(task);
  }

  async resume(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    if (this.active.has(task.id)) throw taskError("BUSY", "该任务正在执行中");
    if (task.state === "completed") {
      return { status: "already_completed", task: this.publicTask(task) };
    }
    if (!RESUMABLE_STATES.has(task.state)) {
      throw taskError("INVALID_STATE", "当前任务状态不能继续");
    }
    if (!(await this.canResumeTask(task))) {
      task.resumable = false;
      throw taskError("TASK_NOT_RESUMABLE", "任务没有可继续的候选副本和检查点");
    }
    if (task.kind === "climate-build") this.checkClimate?.(task);
    task.resumeCount = Number(task.resumeCount || 0) + 1;
    task.resumable = true;
    this.dispatch(task, "resume", "resume");
    return this.publicTask(task);
  }

  async retry(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    if (this.active.has(task.id)) throw taskError("BUSY", "该任务正在执行中");
    if (!RESUMABLE_STATES.has(task.state) || !(await this.canResumeTask(task))) {
      throw taskError("TASK_NOT_RETRYABLE", "任务没有可重试的未完成副作用边界");
    }
    if (task.kind === "climate-build") this.checkClimate?.(task);
    task.retryCount = Number(task.retryCount || 0) + 1;
    task.resumable = true;
    this.dispatch(task, "resume", "retry");
    return this.publicTask(task);
  }

  async reapply(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    if (task.state === "completed") {
      task.reapplyCount = Number(task.reapplyCount || 0) + 1;
      task.updatedAt = this.now();
      await this.persist(task);
      await this.recordAudit("task.reapply_already_applied", task, {
        message: "已完成的任务没有重复执行副作用",
      });
      return { status: "already_applied", task: this.publicTask(task) };
    }
    if (this.active.has(task.id)) throw taskError("BUSY", "该任务正在执行中");
    if (!RESUMABLE_STATES.has(task.state) || !(await this.canResumeTask(task))) {
      throw taskError("TASK_NOT_REAPPLICABLE", "当前任务不能重新应用");
    }
    task.reapplyCount = Number(task.reapplyCount || 0) + 1;
    task.resumable = true;
    this.dispatch(task, "resume", "reapply");
    return { status: "resumed", task: this.publicTask(task) };
  }

  dispatch(task, mode, counter) {
    if(this.active.has(task.id))throw taskError("BUSY","该任务正在执行中");
    const controller = new AbortController();
    const promise = this.run(task, mode, counter, controller.signal).finally(() => {
      this.active.delete(task.id);
    });
    this.active.set(task.id, { controller, promise });
    return promise;
  }

  async run(task, mode, counter, signal) {
    const timestamp = this.now();
    task.state = "running";
    task.stage = "checking-source";
    task.attempts = Number(task.attempts || 0) + 1;
    task.startedAt ||= timestamp;
    task.completedAt = undefined;
    task.error = undefined;
    task.updatedAt = timestamp;
    task.progress = {
      ...task.progress,
      completed: Math.max(0, Number(task.progress?.completed) || 0),
      percent: task.kind==="climate-build"?task.progress.percent:1,
      message: mode === "resume" ? "正在核对已完成操作" : task.kind==="climate-build"?"准备生成组合板":"正在启动受控变更任务",
      updatedAt: timestamp,
    };
    await this.persist(task);
    await this.recordAudit(
      counter === "retry"
        ? "task.retry_started"
        : counter === "reapply"
          ? "task.reapply_started"
          : counter === "resume"
            ? "task.resumed"
            : "task.started",
      task,
      { details: { mode: mode, attempt: task.attempts } },
    );
    let terminalReported = false;
    try {
      const onProgress = async (update) => {
        const stage = String(update?.stage || task.stage || "running");
        const total = Number(update?.total) || Number(task.progress?.total) || 1;
        const completed = Math.max(
          0,
          Math.min(total, Number(update?.completed ?? task.progress?.completed) || 0),
        );
        task.stage = stage;
        task.progress = {
          completed,
          total,
          percent: Number.isFinite(update?.percent)
            ? Math.max(0, Math.min(100, Math.round(update.percent)))
            : progressPercent(stage, completed, total),
          message: String(update?.message || stage).slice(0, 200),
          updatedAt: this.now(),
        };
        task.updatedAt = this.now();
        await this.persist(task);
        await this.recordAudit("task.progress", task);
      };
      const transaction = task.kind==="climate-build"
        ? await this.climateRunner(task,{signal,onProgress})
        : mode === "resume"
          ? await this.mutations.resume(task.transactionId, { signal, onProgress })
          : await this.mutations.apply(task.transactionId, { signal, onProgress });
      task.state = "completed";
      task.stage = "completed";
      task.progress = {
        ...task.progress,
        completed: transaction.changeCount || task.progress?.total || 1,
        total: transaction.changeCount || task.progress?.total || 1,
        percent: 100,
        message: transaction.reviewMessage || "任务完成并已回读验证",
        updatedAt: this.now(),
      };
      task.resultRef = {
        transactionId: transaction.id,
        checkpointId: transaction.checkpoint?.id || "",
        candidatePath: transaction.candidatePath || "",
      };
      task.resumable = false;
      task.completedAt = this.now();
      terminalReported = true;
      await this.recordAudit("task.completed", task, { message: transaction.reviewMessage || "候选副本已验证" });
    } catch (error) {
      const cancelled =
        signal.aborted ||
        error?.code === "CANCELLED" ||
        /任务已取消|已取消/.test(String(error?.message || ""));
      task.state = cancelled ? "cancelled" : "failed";
      task.stage = task.state;
      task.error = cleanError(
        cancelled ? { code: "CANCELLED", message: "任务已取消，未继续后续阶段" } : error,
      );
      task.completedAt = this.now();
      task.resumable = await this.canResumeTask(task);
      terminalReported = true;
      await this.recordAudit(cancelled ? "task.cancelled" : "task.failed", task, {
        message: task.error.message,
        details: { errorCode: task.error.code },
      });
    } finally {
      task.updatedAt = this.now();
      await this.persist(task);
      if (!terminalReported) {
        await this.recordAudit("task.failed", task, {
          details: { errorCode: task.error?.code || "TASK_FAILED" },
        });
      }
      await this.recordAudit("task.finished", task, {
        details: { mode, attempt: task.attempts },
      });
    }
    return this.publicTask(task);
  }

  async cancel(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    const active = this.active.get(task.id);
    if (!active || !ACTIVE_STATES.has(task.state)) {
      return this.publicTask(task);
    }
    if (task.state !== "cancelling") {
      task.state = "cancelling";
      task.stage = "cancelling";
      task.updatedAt = this.now();
      task.progress = {
        ...task.progress,
        message: "正在等待当前官方调用结束并停止后续阶段",
        updatedAt: this.now(),
      };
      active.controller.abort(taskError("CANCELLED", "任务已取消"));
      await this.persist(task);
      await this.recordAudit("task.cancel_requested", task);
    }
    return this.publicTask(task);
  }

  async wait(id, waitMs = 30000) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    const active = this.active.get(task.id);
    if (!active) return this.publicTask(task);
    const bounded = Math.max(1, Math.min(55000, Number(waitMs) || 30000));
    let timer;
    try {
      await Promise.race([
        active.promise,
        new Promise((resolve) => {
          timer = setTimeout(resolve, bounded);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    return this.publicTask(task);
  }

  async waitForCompletion(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    if (!task) throw taskError("NOT_FOUND", "找不到持久任务");
    const active = this.active.get(task.id);
    if (active) await active.promise;
    return this.publicTask(task);
  }

  async get(id) {
    await this.init();
    const task = this.tasks.get(String(id || ""));
    return task ? this.publicTask(task) : null;
  }

  async railQueues(changes) {
    await this.init();
    const ids = new Set(changes.map(change => change.id));
    const queue = [], productTasks = [];
    for (const task of this.tasks.values()) {
      if (task.kind === "climate-build") {
        const row = this.publicTask(task);
        if (row.canResume) {
          try { this.checkClimate?.(task); }
          catch (error) {
            row.blocked = error.message;
            row.canResume = row.canRetry = false;
          }
        }
        productTasks.push(row);
      } else if (ids.has(task.transactionId)) queue.push(this.publicTask(task));
    }
    const recent = (a,b) => b.updatedAt - a.updatedAt;
    return {queue: queue.sort(recent), productTasks: productTasks.sort(recent)};
  }

  async list({ limit = 50, offset = 0 } = {}) {
    await this.init();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 512) {
      throw taskError("INVALID_ARGUMENT", "任务数量必须是 1 到 512 的整数");
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw taskError("INVALID_ARGUMENT", "任务偏移量必须是非负整数");
    }
    return [...this.tasks.values()]
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .slice(offset, offset + limit)
      .map((task) => this.publicTask(task));
  }
}

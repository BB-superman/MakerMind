import {reviseDraft} from "./requirement-workflow.mjs";
import {signalGoal} from "./functional-wish.mjs";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { normalizeProjectPath } from "./project-library.mjs";

export function intent(text) {
  if (/^(暂停|取消|继续|重试|查看|查询).{0,5}(任务|生成|进度)/.test(text)) return "control";
  if (/^(为什么|怎么|如何|能否|可以吗|解释|讨论|假如|如果)|[?？]$/.test(text)) return "discussion";
  if (/检查|审计|体检|DRC|ERC/i.test(text)) return "review";
  if (/新增|增加|更换|修改|改成|改为|移动|调整|删除/.test(text)) return "change";
  if (signalGoal(text) || /设计|生成|制作|新建|搭建|创建|做一|做个|画一|build |create |design /i.test(text))
    return "create";
  return /工程|器件|电阻|引脚|网络|清单|BOM/i.test(text) ? "query" : "chat";
}

export class Conversations {
  constructor({ file, current, wish, models, audit, notify, ready, onlineLookup, verifyParts, onlineGenerate, onlineRecover, simulate, onGenerated }) {
    Object.assign(this, { file, current, wish, models, audit, notify, ready, onlineLookup, verifyParts, onlineGenerate, onlineRecover, simulate, onGenerated });
    this.sessions = new Map();
    if (existsSync(file)) {
      try {
        this.sessions = new Map(JSON.parse(readFileSync(file, "utf8")));
      } catch {
        renameSync(file, file + ".unreadable-" + randomUUID());
      }
    }
    this.requests = new Map();
    this.active = null;
    for (const s of this.sessions.values())
      if (s.running) {
        Object.assign(s, {
          running: false,
          stage: "interrupted",
          message: s.onlineWrite ? "在线生成中断，请核对云端工程，勿重复创建" : s.previewOnly ? "在线预检已中断，可重新预检" : "生成已中断，请核对草稿后重试",
        });
      }
  }
  save(s) {
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify([...this.sessions]));
    renameSync(tmp, this.file);
    this.notify({
      scope: s.scope,
      taskId: s.taskId,
      path: s.path,
      stage: s.stage,
      message: s.message,
    });
  }
  state(scope, home = false) {
    if (typeof scope !== "string" || !/^agent-session:.{1,300}$/.test(scope))
      throw Error("无效会话");
    if (!this.sessions.has(scope)) {
      const p = home ? { kind: "none", path: "", uuid: "" } : this.current();
      this.sessions.set(scope, {
        scope,
        ...p,
        mode: "auto",
        stage: "idle",
        text: "",
        running: false,
      });
      this.save(this.sessions.get(scope));
    }
    return this.sessions.get(scope);
  }
  check(s) {
    const p = this.current();
    if(s.kind==="existing" && s.versionId && p.versionId && s.versionId!==p.versionId)
      throw Error("工程版本变化，请重新打开工程");
    if (
      s.kind !== "none" &&
      (s.kind !== p.kind ||
        (s.path
          ? normalizeProjectPath(p.path) !== normalizeProjectPath(s.path)
          : !s.uuid || s.uuid !== p.uuid))
    )
      throw Error("请先切回本对话绑定的工程");
  }
  prepare(scope, text) {
    const s = this.state(scope);
    this.check(s);
    const value = text.trim();
    const type = intent(value);
    if (
      !s.running &&
      ["none", "draft"].includes(s.kind) &&
      !/^(确认|开始|立即)生成/.test(value) &&
      (type === "create" || (s.stage === "proposal" && !["control","discussion","review"].includes(type) &&
        /使用|换成|改为|改成|调整为|不要|需要|增加|供电|显示|尺寸|预算|传感器|接口|锁定|[0-9]\s*(V|mm|寸|Ω)/i.test(value))) &&
      s.mode === "auto"
    ) {
      const next=s.stage==="proposal" ? reviseDraft(s.text,value) : value;
      if(next && next!==s.text)delete s.onlineParts;
      s.text=next ?? s.text;
      s.stage = "proposal";
      s.message =
        next===null ? "存在锁定项或多个匹配项，已保留原需求，请在需求卡中核对" :
        s.text.length > 4000 ? "需求过长，请精简至 4000 字以内后确认" : "请核对需求，确认后才会生成";
      this.save(s);
    }
    if (type === "control") {
      s.control = /^(取消|暂停)/.test(value)
        ? "cancel"
        : /^(继续|重试)/.test(value)
          ? "resume"
          : "status";
      this.save(s);
    }
    const requestId = randomUUID();
    if (this.requests.size >= 1024) this.requests.delete(this.requests.keys().next().value);
    const {mode, kind, path, uuid, versionId, taskId, modelId} = s;
    this.requests.set(requestId, {
      requestId, scope, sessionId: scope, mode, type, kind, path, uuid, queryText:value,
      projectId: uuid || path, versionId, taskId, modelId,
    });
    return requestId;
  }
  validate(r) {
    const s = this.state(r.scope);
    this.check(s);
    if (s.path !== r.path || s.kind !== r.kind || s.uuid !== r.uuid ||
        s.versionId !== r.versionId || s.taskId !== r.taskId)
      throw Error("会话绑定已改变，请重新发送");
    if (s.mode === "discussion") r.mode = "discussion";
    return s;
  }
  take(id, cfg) {
    const r = this.requests.get(id);
    this.requests.delete(id);
    if (!r) return { mode: "discussion", kind: "none" };
    const s = this.validate(r);
    r.modelId = cfg.id;
    if (!s.running && s.modelId !== cfg.id) {
      if (s.onlineParts) { delete s.onlineParts; s.message = "模型已更新，请重新预检"; }
      s.modelId = cfg.id;
      this.save(s);
    }
    return { ...r, kind: s.kind, mode: s.mode === "discussion" ? "discussion" : r.mode };
  }
  recordChange(turn, plan) {
    const s = this.state(turn.scope);
    s.change = { id: plan.id, changeCount: plan.changeCount, state: plan.state };
    this.save(s);
  }
  async action({ scope, action, text, mode, modelId, name, taskId, ref, code }) {
    const s = this.state(scope, action === "home");
    if (action === "home" || action === "get") return s;
    if (
      action === "save" &&
      !s.running &&
      ["proposal", "failed", "cancelled", "interrupted"].includes(s.stage) &&
      typeof text === "string" &&
      text.length <= 4000
    ) {
      if (s.previewOnly && s.text !== text) s.message = "需求已更新，请重新预检";
      if (s.text !== text) delete s.onlineParts;
      s.text = text;
      this.save(s);
      return s;
    }
    if (action === "cancel") {
      if (
        !s.running ||
        this.active?.taskId !== taskId ||
        taskId !== s.taskId ||
        s.stage === "switching"
      )
        throw Error("任务已结束或正在发布");
      this.active.controller.abort();
      return s;
    }
    if (s.running) throw Error("当前会话正在生成");
    if (action === "choose-part" || action === "approve-parts") {
      const list = s.onlineParts;
      if (!list || list.stale || s.kind !== "none" || s.mode !== "auto" || s.stage !== "proposal" ||
          taskId !== s.taskId || list.taskId !== taskId || modelId !== list.modelId ||
          s.text !== text || list.text !== text || list.name !== name?.trim())
        throw Error("需求或预检已变化，请重新预检");
      if (action === "choose-part") {
        const item = list.items.find(row => row.id === ref);
        if (item?.candidates?.filter(c => c.code === code).length !== 1)
          throw Error("所选料号不在该位号的候选中");
        s.onlineParts = {...list, items:list.items.map(row=>row===item ? {...row,choice:code} : row)};
        delete s.onlineParts.approved;
        delete s.onlineParts.pinEvidence;
        s.message = "已更新器件选择，请核对后确认清单";
      } else {
        if (!list.items.length || list.items.some(row => row.reason ||
          row.candidates?.filter(c => c.code === row.choice).length !== 1))
          throw Error("仍有未核实的器件，请先补全清单");
        const pinEvidence=await this.verifyParts?.(list);
        if (s.onlineParts !== list || s.mode !== "auto" || s.stage !== "proposal")
          throw Error("预检已更新，请重新确认");
        await this.audit.append({type:"wish.parts.approved",taskId,transactionId:scope,
          details:{pinEvidence,parts:list.items.map(row=>[row.id,row.choice])}});
        if (s.onlineParts !== list || s.mode !== "auto" || s.stage !== "proposal")
          throw Error("预检已更新，请重新确认");
        list.pinEvidence=pinEvidence;
        list.approved = true;
        s.message = pinEvidence ? "已核对 "+pinEvidence.length+" 个器件的库引脚和焊盘，尚未创建工程" : "器件清单已确认，尚未创建工程";
      }
      this.save(s);
      return s;
    }
    if (action === "mode" && ["auto", "discussion"].includes(mode)) {
      s.mode = mode;
      this.save(s);
      return s;
    }
    if (action === "edit" && s.mode === "auto" && ["none", "draft"].includes(s.kind)) {
      s.stage = "proposal";
      s.message = "确认后才会生成工程";
      this.save(s);
      return s;
    }
    if (action === "dismiss") {
      delete s.onlineParts;
      s.stage = "idle";
      s.message = "";
      this.save(s);
      return s;
    }
    const recovering = action === "recover-online";
    if (recovering && (!this.onlineRecover || !s.onlineWrite?.uuid || !s.onlineWrite.list?.approved ||
        s.kind !== "none" || s.mode !== "auto" || taskId !== s.taskId ||
        s.onlineWrite.list.text !== s.text || text !== s.text))
      throw Error("无法恢复，请核对原需求与生成记录");
    const online = recovering || action === "generate-online";
    const list = s.onlineParts;
    if (online && !recovering && (!this.onlineGenerate || !list?.approved || list.stale || s.onlineWrite || s.kind !== "none" ||
        s.stage !== "proposal" || taskId !== list.taskId || taskId !== s.taskId ||
        modelId !== list.modelId || s.text !== text || text !== list.text || !list.name ||
        name?.trim() !== list.name || list.name.length > 100))
      throw Error("请核对云端工程与已确认清单，禁止重复创建");
    if (
      !(online || action === "confirm" || (action === "preview-online" && s.kind === "none")) ||
      s.mode !== "auto" ||
      !["none", "draft"].includes(s.kind) ||
      !["proposal", "failed", "cancelled", "interrupted"].includes(s.stage)
    )
      throw Error("当前状态不允许生成");
    this.check(s);
    if (this.active) throw Error("另一个生成任务正在运行");
    if (typeof text !== "string" || !text.trim() || text.length > 4000)
      throw Error("请填写 1 到 4000 字的需求");
    const cfg = this.models().find((m) => m.id === modelId && m.enabled !== false);
    const previewOnly = action === "preview-online";
    const previous = previewOnly && list && list.modelId === modelId &&
      list.name === (name?.trim() || "在线预检") && list.text === text.trim() ? list : null;
    if (previous) s.onlineParts = {...previous, approved:false, stale:true};
    else if (!online) delete s.onlineParts;
    Object.assign(s, {
      previewOnly,
      text: text.trim(),
      modelId: recovering ? s.onlineWrite.list.modelId : modelId,
      taskId: randomUUID(),
      stage: "starting",
      running: true,
      message: "正在准备工程",
    });
    const controller = new AbortController();
    this.active = { taskId: s.taskId, controller };
    const initial = this.current();
    const log = (type) =>
      this.audit.append({
        type: "wish." + type,
        taskId: s.taskId,
        transactionId: scope,
        details: { projectId: s.uuid || s.onlineWrite?.uuid, versionId: s.versionId },
        state: s.stage,
        projectName: s.project,
      });
    try {
      this.save(s);
      await log(recovering ? "recovery.started" : previewOnly ? "preview.started" : "started");
      if (!recovering && !cfg) throw Error("请在模型设置中启用模型并重新选择");
      await this.ready();
      this.check(s);
      controller.signal.throwIfAborted();
      if (s.kind === "none" && !online) {
        const unchanged = () => {
          controller.signal.throwIfAborted();
          const current = this.current();
          if (initial.path !== current.path || initial.uuid !== current.uuid)
            throw Error("工程已切换，请重新确认生成");
        };
        unchanged();
        if (previewOnly) {
          if (!this.onlineLookup) throw Error("未连接在线器件库");
          const { plan, prepared, preview } = await this.wish.prepareOnlineWish(cfg, s.text, name?.trim() || "在线预检", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(420000)]),
            invoke: this.onlineLookup,
            onProgress: ({ stage, message }) => {
              s.stage = stage;
              s.message = message;
              this.save(s);
            },
          });
          controller.signal.throwIfAborted();
          let simulation;
          if (plan.proposal?.request && this.simulate) {
            s.message = "正用 ngspice 核对推荐方案";
            this.save(s);
            simulation = await previewSimulation(this.simulate, plan.proposal.request);
            controller.signal.throwIfAborted();
          }
          s.onlineParts = {
            simulation,
            name: name?.trim() || "在线预检", taskId:s.taskId, modelId, text:s.text, plan,
            parts:prepared?.skeleton?.parts, schematic:prepared?.skeleton?.sch,
            items: preview.items.map(row => {
              const prior = previous?.items.find(item => item.id === row.id);
              const old = prior?.candidates?.find(c => c.code === prior.choice);
              if (!old) return {...row, choice:row.candidates?.[0]?.code};
              const match = row.candidates?.find(c => ["code","uuid","symbol","footprint","packageName"]
                .every(key => c[key] === old[key]));
              return {...row, choice:match?.code, priorCode:match ? undefined : old.code};
            }),
          };
          const rows = preview.items.map(item => item.id + " " + (item.reason ||
            item.candidates.length + " 个候选（含 " + item.candidates[0].code + "）"));
          s.stage = "proposal";
          s.message = "在线预检 " + plan.recipe + " · " + rows.join("，") +
            (preview.unresolved.length ? "。缺项待核实。" : "。待核对引脚。") + "未创建工程。";
          await log(preview.unresolved.length ? "preview.unresolved" : "preview.resolved");
          return s;
        }
        const draft = await this.wish.createDraft(name, unchanged);
        Object.assign(s, {
          path: draft.path,
          kind: "draft",
          project: draft.name,
          uuid: draft.uuid,
          versionId: draft.draftId,
        });
        this.save(s);
        await log("bound");
      }
      controller.signal.throwIfAborted();
      this.check(s);
      const result = recovering ? await this.onlineRecover(s.onlineWrite,controller.signal) :
        online ? await this.onlineGenerate(list, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(600000)]),
        progress: (stage,message) => { Object.assign(s,{stage,message}); this.save(s); },
        checkpoint: write => { s.onlineWrite = {...write,list:structuredClone(list)}; this.save(s); },
      }) : await this.wish.generate(cfg, s.text, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(420000)]),
        onProgress: ({ stage, message }) => {
          if (stage === "generated" || stage === "failed") return;
          s.stage = stage;
          s.message = message;
          this.save(s);
        },
      });
      if (recovering && (result.uuid !== s.onlineWrite.uuid || !result.report?.matched))
        throw Error("工程回读结果未通过，保留中断记录");
      Object.assign(s, {
        kind: "existing",
        project: result.projectName,
        path: result.path,
        uuid: result.uuid,
        versionId: online ? result.uuid : s.taskId,
        ...(online ? {assembly:result.report} : {}),
        stage: "generated",
        message: result.message,
      });
      this.save(s);
      try {
        this.onGenerated?.(s, online ? (recovering ? s.onlineWrite.list : list) : undefined);
      } catch (error) {
        s.message += " 需求记录保存失败，已保留原对话：" + error.message;
      }
      await log("bound");
      await log(recovering ? "recovery.verified" : "generated");
    } catch (error) {
      if (s.stage === "generated") throw error;
      s.stage = controller.signal.aborted ? "cancelled" : "failed";
      s.message = controller.signal.aborted ? (previewOnly ? "在线预检已取消，未创建工程" : "已取消，继续时将从草稿重新构建") : error.message;
      if (online) s.message = (controller.signal.aborted ? "在线生成已取消" : error.message) +
        (s.onlineWrite ? "。请核对云端工程「" + s.onlineWrite.name + "」，勿重复创建" : "。请重新预检");
      await log(previewOnly ? "preview." + s.stage : s.stage);
    } finally {
      this.active = null;
      s.running = false;
      this.save(s);
    }
    return s;
  }
}

export async function previewSimulation(simulate, request) {
  try {
    const {id, verified, measured, error, status} = await simulate(request);
    const summary = !measured ? error?.message || status :
      request.analysis === "divider-dc" ? "输出 "+measured.vout+" V" :
      request.frequency.toFixed(2)+" Hz，增益 "+measured.magnitude.toFixed(4)+"，相位 "+measured.phaseDegrees.toFixed(2)+"°";
    return {id, verified, summary};
  } catch (error) {
    return {verified:false, summary:error.message};
  }
}

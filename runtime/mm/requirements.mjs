import {basis} from "./functional-wish.mjs";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { requirementOperations } from "./requirement-workflow.mjs";
import { localProjectId, workspaceProjectId, normalizeProjectPath } from "./project-library.mjs";

export function requirementProjectId(project, library = []) {
  if (project.path) {
    const key = normalizeProjectPath(project.path);
    return (
      library.find((p) => normalizeProjectPath(p.localPath) === key)?.id ||
      localProjectId(project.path)
    );
  }
  if (project.uuid) return workspaceProjectId(project.uuid);
  throw Error("请先打开工程");
}
const disciplines = [
  "selection",
  "schematic",
  "pcb",
  "enclosure",
  "firmware",
  "verification",
  "delivery",
];
export const lockKinds = [
  "model",
  "footprint",
  "position",
  "rotation",
  "interface",
  "pin",
  "board",
  "preserve",
];
const origins = ["user", "recommendation", "engineering", "missing"];
const categories = [
  "name",
  "purpose",
  "type",
  "function",
  "dimensions",
  "budget",
  "power",
  "interface",
  "component",
  "decision",
  "acceptance",
  "lock",
];
const txt = (s, max = 4000) => {
  if (typeof s !== "string" || !s.trim() || s.length > max) throw Error("需求字段为空或过长");
  return s.trim();
};
export function impact(text) {
  if (/显示|屏幕|OLED|按键|按钮|主控|传感器|接口|供电|电源|USB|引脚|电阻|电容|分压|滤波|截止频率|阻值|容值|电压|电流|\d\s*(?:[kM]?Ω|[pnumµμ]?F|[mk]?V|[kM]?Hz)/i.test(text))
    return [...disciplines];
  if (/外壳|开孔|安装柱/.test(text)) return ["enclosure", "verification", "delivery"];
  if (/固件|刷新|软件/.test(text)) return ["firmware", "verification", "delivery"];
  if (/预算|成本/.test(text)) return ["selection", "delivery"];
  return [...disciplines];
}
export function requirementItem(input) {
  const { source = "user", category = "function" } = input;
  if (!origins.includes(source) || !categories.includes(category))
    throw Error("无效的需求来源或类别");
  const text = txt(input.text);
  const item = {
    id: randomUUID(),
    text,
    source,
    category,
    confirmed: source === "user",
    domains: impact(text),
    verification: "unverified",
    method: input.method ? txt(input.method) : "",
    evidence: [],
  };
  if (category === "lock") {
    if (!lockKinds.includes(input.lock?.kind)) throw Error("无效锁定类型");
    item.lock = { kind: input.lock.kind, target: txt(input.lock.target, 120) };
  }
  return item;
}
export function parseRequirements(text) {
  return txt(text)
    .split(/[\n，。；;]+/)
    .map((x) => x.trim())
    .filter(value => value && !/^(?:请|麻烦)?(?:用中文|用英文)?(?:简短|简洁|简单|详细|简要)?(?:地)?(?:回答|回复|作答)(?:即可|一下)?[！! ]*$/.test(value))
    .flatMap((value) => {
      if (/^(?:请)?锁定/.test(value)) {
        const locks = requirementOperations(value, {items:[]});
        if (locks.length) return locks.map(requirementItem);
      }
      let category = "function";
      if (/分压器|滤波器|温湿度计/.test(value)) category = "type";
      else if (/供电|电源|输入|输出/.test(value)) category = "power";
      else if (/电阻|电容/.test(value)) category = "component";
      else if (/预算|成本/.test(value)) category = "budget";
      else if (/尺寸|长宽|毫米|mm\b/i.test(value)) category = "dimensions";
      else if (/接口|I2C|SPI|USB/i.test(value)) category = "interface";
      else if (/显示|传感器|主控|OLED|SHT|ESP32/i.test(value)) category = "component";
      else if (/用于|用途/.test(value)) category = "purpose";
      const source = /^(建议|推荐|可选|AI推荐)/i.test(value)
        ? "recommendation"
        : /^(待确认|缺少|未确定)/.test(value)
          ? "missing"
          : "user";
      return requirementItem({ category, source, text: value });
    });
}

export class RequirementsStore {
  constructor(directory) {
    this.directory = directory;
  }
  file(projectId) {
    return join(
      this.directory,
      createHash("sha256").update(txt(projectId)).digest("hex"),
      "requirements.json",
    );
  }
  read(projectId) {
    const file = this.file(projectId);
    if (!existsSync(file)) return { schemaVersion: 1, projectId, version: 0, history: [] };
    const doc = JSON.parse(readFileSync(file, "utf8"));
    if (
      doc.schemaVersion !== 1 ||
      doc.projectId !== projectId ||
      doc.history?.at(-1)?.version !== doc.version
    )
      throw Error("需求记录版本异常，已停止写入");
    return doc;
  }
  get(projectId, version) {
    const doc = this.read(projectId);
    const snapshot =
      version === undefined ? doc.history.at(-1) : doc.history.find((x) => x.version === version);
    if (version !== undefined && !snapshot) throw Error("找不到指定需求版本");
    return (
      snapshot || {
        projectId,
        version: 0,
        name: "",
        items: [],
        checks: [],
        changed: [],
        domains: [],
      }
    );
  }
  history(projectId) {
    return this.read(projectId).history;
  }
  save(doc) {
    const file = this.file(doc.projectId);
    mkdirSync(dirname(file), { recursive: true });
    const tmp = file + "." + randomUUID() + ".tmp";
    writeFileSync(tmp, JSON.stringify(doc, null, 2), { flag: "wx" });
    renameSync(tmp, file);
  }
  bindHistory(projectId,projectVersion,name,items,drafts) {
    const history=drafts.map(snapshot=>({...snapshot,projectId}));
    const next={name:txt(name,200),items};
    const prior=history.at(-1) || this.get(projectId);
    const delta=this.diff(prior,next);
    if(!history.length || delta.domains.length) {
      history.push({...next,projectId,projectVersion,version:history.length+1,
        createdAt:Date.now(),checks:[],...delta});
    } else {
      history.at(-1).projectVersion=projectVersion;
    }
    this.save({schemaVersion:1,projectId,version:history.length,history});
    return history.at(-1);
  }
  initialize(projectId, name, text, projectVersion, proposal) {
    const current = this.get(projectId);
    if (current.version) return current;
    const items = initialRequirements(text, proposal);
    return this.commit(
      projectId,
      0,
      { name: txt(name, 200), items },
      projectVersion,
    );
  }
  propose(projectId, operations) {
    const current = this.get(projectId);
    const next = structuredClone(current);
    if (!Array.isArray(operations) || !operations.length || operations.length > 100)
      throw Error("请提供有效的需求变更");
    for (const op of operations) {
      if (op.action === "add") {
        next.items.push(requirementItem(op));
        continue;
      }
      if (op.action === "rename") {
        next.name = txt(op.text, 200);
        continue;
      }
      const i = next.items.findIndex((x) => x.id === op.id);
      if (i < 0) throw Error("需求条目不存在");
      const old = next.items[i];
      if (op.action === "remove") next.items.splice(i, 1);
      else if (op.action === "accept" && old.source === "recommendation") old.confirmed = true;
      else if (op.action === "edit") {
        const updated = requirementItem({ ...old, ...op, source: "user", category: old.category });
        next.items[i] = { ...updated, id: old.id, evidence: old.evidence };
      } else throw Error("无效需求操作");
    }
    return {
      projectId,
      baseVersion: current.version,
      operations,
      before: current,
      after: next,
      ...this.diff(current, next),
    };
  }
  diff(before, after) {
    const left = new Map(before.items.map((x) => [x.id, x]));
    const right = new Map(after.items.map((x) => [x.id, x]));
    const changed = [...new Set([...left.keys(), ...right.keys()])].filter((id) => {
      const key = (item) =>
        item &&
        JSON.stringify([
          item.text,
          item.confirmed,
          item.method,
          item.lock,
          item.source,
          item.category,
        ]);
      return key(left.get(id)) !== key(right.get(id));
    });
    const domains = new Set(before.name !== after.name ? ["delivery"] : []);
    for (const id of changed)
      for (const item of [left.get(id), right.get(id)])
        for (const d of item?.domains || []) domains.add(d);
    return { changed, domains: [...domains] };
  }
  apply(projectId, baseVersion, operations, projectVersion) {
    const proposal = this.propose(projectId, operations);
    return this.commit(projectId, baseVersion, proposal.after, projectVersion);
  }
  restore(projectId, baseVersion, version, projectVersion) {
    return this.commit(
      projectId,
      baseVersion,
      this.get(projectId, version),
      projectVersion,
      version,
    );
  }
  commit(projectId, baseVersion, next, projectVersion, restoredFrom) {
    const doc = this.read(projectId);
    if (doc.version !== baseVersion) throw Error("需求已变化，请重新确认");
    const before = this.get(projectId);
    const { changed, domains } = this.diff(before, next);
    if (!domains.length && !restoredFrom) throw Error("需求没有变化");
    const items = structuredClone(next.items);
    for (const item of items)
      if (changed.includes(item.id) && item.evidence.length) item.verification = "stale";
    const checks = before.checks.map((c) => ({
      ...c,
      stale:
        c.stale ||
        (c.itemIds.length
          ? c.itemIds.some((id) => changed.includes(id))
          : domains.includes(c.domain)),
    }));
    const snapshot = {
      projectId,
      projectVersion: projectVersion || "",
      version: ++doc.version,
      name: next.name,
      createdAt: Date.now(),
      ...(restoredFrom ? {restoredFrom} : {}),
      items,
      checks,
      changed,
      domains,
    };
    doc.history.push(snapshot);
    this.save(doc);
    return snapshot;
  }
  recordCheck(projectId, version, { id, domain, itemIds = [], projectVersion, result, evidence }) {
    const doc = this.read(projectId);
    const current = doc.history.at(-1);
    if (
      !current ||
      current.version !== version ||
      !disciplines.includes(domain) ||
      !["passed", "failed", "unverified"].includes(result)
    )
      throw Error("检查版本或结果无效");
    if (!Array.isArray(itemIds) || itemIds.some((id) => !current.items.some((i) => i.id === id)))
      throw Error("检查关联的需求不存在");
    const check = {
      id: txt(id),
      domain,
      itemIds,
      projectVersion: txt(projectVersion),
      version,
      result,
      evidence: txt(evidence),
      stale: false,
    };
    if (current.checks.some((c) => c.id === id)) throw Error("检查已记录");
    current.checks.push(check);
    for (const item of current.items)
      if (itemIds.includes(item.id)) {
        item.evidence.push(check);
        item.verification = result;
      }
    this.save(doc);
    return check;
  }
  check(projectId) {
    const { items } = this.get(projectId);
    const confirmed = items.filter(i => i.confirmed && !i.lock);
    const conflicts = [];
    for (const topic of ["联网", "主控", "固件"]) {
      const negative = new RegExp("(?:无需|无|不需要|禁止|取消|不允许|不要|不)" + topic);
      const related = confirmed.filter(i => i.text.includes(topic));
      if (related.some(i => negative.test(i.text)) &&
          related.some(i => !negative.test(i.text) && /必须|需要|使用|支持|启用/.test(i.text)))
        conflicts.push({topic, itemIds:related.map(i=>i.id)});
    }
    return {
      conflicts,
      missing: items.filter((i) => i.source === "missing"),
      recommendations: items.filter((i) => i.source === "recommendation" && !i.confirmed),
      locks: items.filter((i) => i.lock && i.confirmed),
      stale: items.filter((i) => i.verification === "stale"),
    };
  }
}

export function initialRequirements(text, proposal) {
  const items = parseRequirements(text);
  if (proposal) {
    const decision = requirementItem({source:"recommendation",category:"decision",text:proposal.text});
    items.push({...decision, confirmed:true, benchRequest:proposal.request, basis:basis(items)});
  }
  return items;
}

export function approvedSelection(parts) {
  return parts?.items?.filter(row=>row.choice).map(row=>[row.id,row.choice]) || [];
}

export function draftRequirements({text,onlineParts}) {
  const current = onlineParts?.approved && !onlineParts.stale && onlineParts.text === text;
  const items=initialRequirements(text,current ? onlineParts.plan?.proposal : undefined);
  const selection=current && approvedSelection(onlineParts);
  if(selection?.length) {
    const chosen=requirementItem({category:"component",source:"engineering",
      text:"已确认选型 · "+selection.map(([ref,code])=>ref+" "+code).join("、")});
    items.push({...chosen,confirmed:true,selection});
    const decision=items.find(i=>i.benchRequest);
    if(decision)decision.basis=basis(items);
  }
  return items;
}

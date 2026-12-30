import { randomUUID } from "node:crypto";

const topics = [
  [/显示屏|显示器|屏幕|OLED/i, /显示屏|显示器|屏幕|OLED/i],
  [/传感器|SHT\d+/i, /传感器|SHT\d+/i],
  [/供电|电源/, /供电|电源/],
  [/联网|离线/, /联网|离线/],
  [/成本|预算/, /成本|预算/],
  [/主控/, /主控/],
];
export function requirementOperations(text, record) {
  if (!text || /^(为什么|怎么|如何|能否|假如|如果|解释)|[?？]$/.test(text)) return [];
  const ops = [];
  for (const part of text
    .split(/[，。；;\n]/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (/^其他|^其余/.test(part)) continue;
    const locked = part.match(/^(?:请)?锁定(.+)/);
    if (locked) {
      for (const name of locked[1].split(/和|与|、/)) {
        const target = name.replace(/(?:的)?(位置|朝向|封装|型号|引脚|尺寸)$/, "").trim();
        if (!target) continue;
        const kind = /朝向/.test(name)
          ? "rotation"
          : /封装/.test(name)
            ? "footprint"
            : /型号/.test(name)
              ? "model"
              : /引脚/.test(name)
                ? "pin"
                : /板框/.test(name)
                  ? "board"
                  : /USB|接口/i.test(name)
                    ? "interface"
                    : "position";
        if (!record.items.some((x) => x.lock?.kind === kind && x.lock.target === target))
          ops.push({
            action: "add",
            category: "lock",
            text: "锁定" + name,
            lock: { target, kind },
          });
      }
      continue;
    }
    if (/增加|新增|追加/.test(part) && /按钮|按键|功能|需求/.test(part)) {
      ops.push({
        action: "add",
        category: "function",
        text:
          part +
          (/切换/.test(text) && !part.includes("切换")
            ? "，" + text.slice(text.indexOf("切换"))
            : ""),
      });
      continue;
    }
    if (!/改为|改成|换成|调整为|不需要|取消联网|无需联网|新增需求|添加需求/.test(part)) continue;
    const topic = topics.find(([re]) => re.test(part));
    if (!topic && !/需求/.test(part)) continue;
    const matches = record.items.filter(
      (x) => !x.lock && x.source !== "engineering" && topic?.[1].test(x.text),
    );
    if (matches.length > 1) throw Error("多条需求匹配，请在需求面板选择具体条目");
    const old = matches[0];
    let value = part.replace(/^请|^把|^将|^新增需求[：:]?|^添加需求[：:]?/, "");
    const size = part.match(/\d+(?:\.\d+)?\s*(?:英寸|寸)/);
    if (old && size && /屏|显示/.test(part) && /\d+(?:\.\d+)?\s*(?:英寸|寸)/.test(old.text))
      value = old.text.replace(/\d+(?:\.\d+)?\s*(?:英寸|寸)/, size[0]);
    ops.push(
      old
        ? { action: "edit", id: old.id, text: value }
        : { action: "add", category: "function", text: value },
    );
  }
  return ops;
}

export class RequirementWorkflow {
  constructor({ store, current, key, audit, notify, session }) {
    Object.assign(this, { store, current, key, audit, notify, session });
    this.pending = new Map();
  }
  context(scope) {
    const p = this.current();
    if (p.kind !== "existing") throw Error("请先打开正式工程");
    const s = scope ? this.session(scope) : null;
    if (s && (s.mode !== "auto" || s.kind !== "existing" || s.running))
      throw Error("当前对话不能修改需求");
    return {
      projectId: this.key(p),
      uuid: p.uuid || "",
      projectVersion: p.versionId || p.uuid || p.path,
      path: p.path || "",
    };
  }
  propose({ scope, operations, restoreVersion, projectId, baseVersion }) {
    const ctx = this.context(scope);
    const before = this.store.get(ctx.projectId);
    if (projectId !== ctx.projectId || baseVersion !== before.version)
      throw Error("工程或需求版本已变化，请刷新");
    const after =
      restoreVersion !== undefined
        ? this.store.get(projectId, restoreVersion)
        : this.store.propose(projectId, operations).after;
    const diff = this.store.diff(before, after);
    if (!diff.domains.length && restoreVersion === undefined) throw Error("需求没有变化");
    const draft = {
      ...ctx,
      ...diff,
      scope,
      id: randomUUID(),
      baseVersion,
      before,
      after,
      restoreVersion,
    };
    if (this.pending.size >= 128) this.pending.delete(this.pending.keys().next().value);
    this.pending.set(draft.id, draft);
    return structuredClone(draft);
  }
  async confirm({ id, confirmed }, restore) {
    const p = this.pending.get(id);
    if (confirmed !== true || !p || restore !== (p.restoreVersion !== undefined))
      throw Error("请重新预览并确认需求");
    const ctx = this.context(p.scope);
    if (
      ctx.projectId !== p.projectId ||
      ctx.path !== p.path ||
      ctx.projectVersion !== p.projectVersion
    )
      throw Error("工程已切换，请重新预览");
    this.pending.delete(id);
    const result = restore
      ? this.store.restore(p.projectId, p.baseVersion, p.restoreVersion, p.projectVersion)
      : this.store.commit(p.projectId, p.baseVersion, p.after, p.projectVersion);
    this.notify(p, result);
    await this.audit.append({
      type: restore ? "requirements.restored" : "requirements.applied",
      transactionId: id,
      details: {
        projectId: p.projectId,
        versionId: String(result.version),
        operationCount: p.changed.length,
      },
    });
    return result;
  }
}

// Revise a single unambiguous value without losing other constraints in the sentence.
export function reviseDraft(text, message) {
  if (!text || text.endsWith(message)) return text || message;
  const append=()=>text+"\n"+message;
  const change=message.replace(/^(?:请)?(?:把|将)?/,"").replace(/[。！]$/,"");
  const match=change.match(/^(.*?)\s*(?:改成|改为|换成|调整为)\s*(.+?)(?:[，,]\s*(?:其他|其余)(?:要求)?不变)?$/);
  if(!match)return append();
  const [,subject,value]=match;
  const sensor=/^(?:SHT|AHT|DHT|BME|HDC)\d+[A-Z0-9-]*$/i;
  let pattern;
  if(sensor.test(value) && /^(?:温湿度)?传感器$|^(?:SHT|AHT|DHT|BME|HDC)\d+[A-Z0-9-]*$|^$/i.test(subject))
    pattern=/(?:SHT|AHT|DHT|BME|HDC)\d+[A-Z0-9-]*/gi;
  else if (/屏|显示|OLED/i.test(subject) && /^\d+(?:\.\d+)?\s*(?:英寸|寸)$/.test(value))
    pattern=/\d+(?:\.\d+)?\s*(?:英寸|寸)/g;
  else if(/^(?:ADC\s*)?(?:输出|输出电压|采样电压)$/i.test(subject) && /^\d+(?:\.\d+)?\s*(?:V|伏)$/i.test(value))
    pattern=/(?<=(?:降到|降至|分压到|分压至|输出电压|输出)\s*)\d+(?:\.\d+)?\s*(?:V|伏)/gi;
  else return append();
  const hits=[...text.matchAll(pattern)];
  if(!hits.length)return append();
  if(hits.length!==1)return null;
  const hit=hits[0];
  if(sensor.test(subject) && subject.toUpperCase()!==hit[0].toUpperCase())return append();
  const clause=text.slice(0,hit.index).split(/[，。；;\n]/).at(-1);
  if(/锁定|禁止修改|不要用|不用/.test(clause))return null;
  if(sensor.test(value) && /锁定(?:温湿度)?传感器(?:型号)?(?!位置)/.test(text))return null;
  if(/寸$/.test(value) && !/屏|显示|OLED/i.test(text))return append();
  return text.slice(0,hit.index)+value+text.slice(hit.index+hit[0].length);
}

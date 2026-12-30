import {basis} from "./functional-wish.mjs";
import {draftRequirements,approvedSelection} from "./requirements.mjs";
import {digest} from "./development.mjs";

export function definitionKey(s) {
  const parts=s.onlineParts;
  return digest([s.text,parts?.approved && !parts.stale && parts.text===s.text ? [parts.plan?.proposal,approvedSelection(parts)] : null]);
}

export function saveDefinition(s,name,requirements,plans) {
  if (s.kind!=="none" || s.mode!=="auto" || s.running || s.onlineWrite || !s.text.trim())
    throw Error("请在未生成工程的自动模式下确认产品定义");
  const key=definitionKey(s);
  const id="definition:"+s.scope;
  const previous=requirements.get(id);
  const title=name?.trim() || "新产品";
  if(title.length>100)throw Error("产品名称过长");
  const items=reconcileItems(s,previous.items);
  const unchanged=!requirements.diff(previous,{name:title,items}).domains.length;
  const record=unchanged ? previous :
    requirements.commit(id,previous.version,{name:title,items},key);
  const plan=plans.make(record,"draft");
  return {key,name:title,version:record.version,planId:plan.planId,count:plan.tasks.length};
}

function reconcileItems(s,previous) {
  const items=draftRequirements(s);
  const remaining=structuredClone(previous);
  for (const [i,item] of items.entries()) {
    const index=remaining.findIndex(old=>old.text===item.text && old.source===item.source &&
      old.category===item.category && JSON.stringify([old.lock,old.benchRequest])===JSON.stringify([item.lock,item.benchRequest]));
    if(index>=0)items[i]=remaining.splice(index,1)[0];
  }
  const decision=items.find(item=>item.benchRequest);
  if(decision)decision.basis=basis(items);
  return items;
}

// Bind the approved snapshot, including recovery from the original online write.
export function bindDefinition(s, list, requirements, plans) {
  const id=s.requirementsId;
  const current=requirements.get(id);
  if(current.version)return plans.make(current,s.versionId);
  const draftId="definition:"+s.scope;
  const history=s.definition ? requirements.history(draftId).slice(0,s.definition.version) : [];
  const previous=history.at(-1);
  const items=reconcileItems({text:s.text,onlineParts:list},previous?.items || []);
  const record=requirements.bindHistory(id,s.versionId,s.project,items,history);
  return plans.make(record,s.versionId);
}

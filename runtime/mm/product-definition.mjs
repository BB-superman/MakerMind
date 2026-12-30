import {basis} from "./functional-wish.mjs";
import {draftRequirements} from "./requirements.mjs";
import {digest} from "./development.mjs";

export function definitionKey(s) {
  const parts=s.onlineParts;
  return digest([s.text,parts?.approved && !parts.stale && parts.text===s.text ? parts.plan?.proposal : null]);
}

export function saveDefinition(s,name,requirements,plans) {
  if (s.kind!=="none" || s.mode!=="auto" || s.running || s.onlineWrite || !s.text.trim())
    throw Error("请在未生成工程的自动模式下确认产品定义");
  const key=definitionKey(s);
  const id="definition:"+s.scope;
  const previous=requirements.get(id);
  const title=name?.trim() || "新产品";
  if(title.length>100)throw Error("产品名称过长");
  const items=draftRequirements(s);
  const remaining=[...previous.items];
  for (const [i,item] of items.entries()) {
    if(item.benchRequest)continue;
    const index=remaining.findIndex(old=>old.text===item.text && old.source===item.source &&
      old.category===item.category && JSON.stringify(old.lock)===JSON.stringify(item.lock));
    if(index>=0)items[i]=remaining.splice(index,1)[0];
  }
  const decision=items.find(item=>item.benchRequest);
  if(decision)decision.basis=basis(items);
  const record=previous.projectVersion===key && previous.name===title ? previous :
    requirements.commit(id,previous.version,{name:title,items},key);
  const plan=plans.make(record,"draft");
  return {key,name:title,version:record.version,planId:plan.planId,count:plan.tasks.length};
}

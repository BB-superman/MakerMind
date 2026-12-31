import {createHash} from "node:crypto";
export const boardRules=Object.freeze({trackGapMil:6,clearanceMil:10,minTrackMil:8,edgeMil:12});
export function alignRules(text){
  const changes=[];
  const output=text.replace(/^\{"type":"RULE",[^\r\n]+/gm,row=>{
    const [head,raw]=row.split("||");
    const [,kind,name]=JSON.parse(JSON.parse(head).id);
    if(!["TRACK","SAFE"].includes(kind)||name!=="copperThickness1oz")return row;
    const body=JSON.parse(raw.replace(/\|$/,""));
    if(body.ruleState!=="DEFAULT")return row;
    const context=body.ruleContext;
    if(kind==="TRACK"){
      for(const t of context.track.content){
        if(t.stroMax<boardRules.minTrackMil)throw Error("线宽超出模板范围");
        const before=t.stroMin;
        t.stroMin=Math.max(before,boardRules.minTrackMil);
        t.stroDef=Math.max(t.stroDef,t.stroMin);
        changes.push({kind,layer:t.layerId,before,after:t.stroMin});
      }
    }else for(const t of context.safeSpacing){
      if(!t.isOpen)continue;
      const min=()=>Math.min(...t.content.flat());
      const before=min();
      t.content=t.content.map(r=>r.map(n=>Math.max(n,boardRules.clearanceMil)));
      changes.push({kind,layer:t.layerId,before,after:min()});
    }
    return head+"||"+JSON.stringify(body)+(raw.endsWith("|")?"|":"");
  });
  if(!["TRACK","SAFE"].every(k=>changes.some(c=>c.kind===k)))throw Error("缺少默认 1oz 规则");
  return {output,changes,sha256:createHash("sha256").update(output).digest("hex")};
}

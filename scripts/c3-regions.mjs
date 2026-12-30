import cli from "../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/cli.js";
import {writeFileSync} from "node:fs";
import {join} from "node:path";

export function antennaRegions(work,bin,zone,create=false){
  const [left,bottom,right,top]=zone;
  const rect=["R",left,top,right-left,top-bottom,0,0];
  const project=join(work,"C3Climate.eprj3");
  const session=cli.openProject(bin,project);
  try{
    const result=cli.invoke(bin,session,`
      await eda.dmt_Project.waitForReady();
      let board;
      for(let i=0;i<40&&!board;i++){
        board=(await eda.dmt_Pcb.getAllPcbsInfo())?.[0];
        if(!board)await new Promise(r=>setTimeout(r,500));
      }
      await eda.dmt_EditorControl.openDocument(board.uuid);
      await new Promise(r=>setTimeout(r,1500));
      const regions=eda.pcb_PrimitiveRegion;
      if(${create}){
        for(const layer of [1,2]){
          const polygon=eda.pcb_MathPolygon.createPolygon(${JSON.stringify(rect)});
          await regions.create(layer,polygon,[5,6,7],"MM antenna "+layer,1,true);
        }
        await eda.pcb_Document.save();
      }
      return (await regions.getAll()).map(x=>({id:x.getState_PrimitiveId(),layer:x.getState_Layer(),rules:x.getState_RuleType(),name:x.getState_RegionName()}));
    `,{timeout:90000});
    writeFileSync(join(work,create?"regions.json":"regions-reopened.json"),JSON.stringify(result,null,2));
    return result;
  }finally{cli.closeSession(bin,session)}
}


export function verifyRegions(text,zone,regions){
  const [left,bottom,right,top]=zone;
  const expected=JSON.stringify([["R",left,top,right-left,top-bottom,0,0]]);
  const saved=new Map();
  for(const line of text.split(/\r?\n/)){
    if(!line.startsWith('{"type":"REGION"'))continue;
    const [header,body]=line.split("||");
    saved.set(JSON.parse(header).id,JSON.parse(body.replace(/\|$/,"")));
  }
  return [1,2].every(layer=>regions.some(r=>{
    const item=saved.get(r.id);
    return r.layer===layer&&[5,6,7].every(rule=>r.rules.includes(rule))&&
      item?.layerId===layer&&item.locked&&item.regionType==="PROHIBIT"&&
      JSON.stringify(item.path)===expected&&["TRACK","COPPER","FILL"].every(k=>item.prohibitType.includes(k));
  }));
}

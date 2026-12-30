import {isolatedGroundPads} from "./native-netdiff.mjs";
import {cli} from "./c3-tools.mjs";
import {copy} from "./c3-bend-repair.mjs";
import {checkPlacement} from "./check-c3-placement.mjs";
import {reviewRouting} from "./review-c3-routing.mjs";
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";

const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const read=file=>JSON.parse(readFileSync(file,"utf8"));
function inspect(project,bin,rect,create){
  const session=cli.openProject(bin,project);
  try{
    return cli.invoke(bin,session,`
      await eda.dmt_Project.waitForReady();
      let boards;
      for(let i=0;i<40;i++){
        boards=await eda.dmt_Pcb.getAllPcbsInfo();
        if(boards?.length)break;
        await new Promise(r=>setTimeout(r,500));
      }
      if(boards?.length!==1)throw Error("Expected single PCB");
      const tab=await eda.dmt_EditorControl.openDocument(boards[0].uuid);
      await eda.dmt_EditorControl.activateDocument(tab);
      if(!await eda.dmt_EditorControl.waitForDocumentReady(tab,20000))throw Error("PCB not ready");
      const pour=eda.pcb_PrimitivePour;
      if(${create}){
        if((await pour.getAll()).length)throw Error("Existing pour");
        for(const layer of [1,2]){
          const poly=eda.pcb_MathPolygon.createPolygon(${JSON.stringify(rect)});
          if(!await pour.create("GND",layer,poly,"solid",false,"MM GND "+layer,5,10,false))throw Error("Pour failed");
        }
        await pour.rebuildAllCopperRegions();
        await eda.pcb_Document.save();
      }
      const borders=(await pour.getAll("GND")).map(p=>({id:p.getState_PrimitiveId(),layer:p.getState_Layer()}));
      const fills=(await eda.pcb_PrimitivePoured.getAll()).map(p=>({id:p.getState_PrimitiveId(),
        layer:p.getState_Layer(),parent:p.getState_PourPrimitiveId(),count:p.getState_PourFills().length}));
      const regions=(await eda.pcb_PrimitiveRegion.getAll()).map(x=>({id:x.getState_PrimitiveId(),layer:x.getState_Layer(),rules:x.getState_RuleType()}));
      return {borders,fills,regions};
    `,{timeout:90000});
  }finally{cli.closeSession(bin,session)}
}

// Only call on a disposable preview copy. The C3 antenna is along the upper edge.
export async function previewGround(project,bin,board,zone){
  const top=Math.min(board.height,zone[1])-20;
  if(board.layers!==2||!(board.width>40&&top>20))throw Error("预览需要双层板及有效的天线下方空间");
  const dir=join(project,"pcb"),files=readdirSync(dir).filter(f=>f.endsWith(".epcb2"));
  if(files.length!==1)throw Error("预览需要单块 PCB");
  const pcb=join(dir,files[0]),rect=["R",20,top,board.width-40,top-20,0,0];
  const report={previewOnly:true,productionEligible:false,original:hash(pcb),rect,zone};
  report.created=inspect(project,bin,rect,true);
  report.reopened=inspect(project,bin,rect,false);
  report.candidate=hash(pcb);
  report.fillsVerified=verifyPour(report,readFileSync(pcb,"utf8"));
  return report;
}

export function pourCopy(src,base,bin,root,{repairGround=false}={}){
  const before=read(join(src,"route-review.json")),board=read(join(src,"design.json")).board;
  const groundPads=repairGround&&before.netMatch&&before.placement.placementMatches?
    isolatedGroundPads(read(join(src,"native-placement.json"))):[];
  if(board.layers!==2||before.counts.pours||!before.regionsVerified||
    (before.nativeDrc!=="passed"&&!groundPads.length))throw Error("铺铜需要禁布区、未铺铜双层副本及原生检查通过或仅有已定位地焊盘断连");
  const work=mkdtempSync(join(root,"c3-pour-")),project=join(work,"C3Climate.eprj3");
  console.log(work);
  const pcb="pcb/PCB1.epcb2",source=join(src,"C3Climate.eprj3",pcb);
  const top=before.scope.rules.antenna[1]-20;
  const rect=["R",20,top,board.width-40,top-20,0,0];
  const report={original:hash(source),groundPads,rect,productionEligible:false};
  copy(join(src,"C3Climate.eprj3"),project);
  for(const f of ["geometry","design","router","route-input"])copyFileSync(join(src,f+".json"),join(work,f+".json"));
  const save=()=>writeFileSync(join(work,"pour-review.json"),JSON.stringify(report,null,2));
  save();
  report.created=inspect(project,bin,rect,true);
  save();
  report.reopened=inspect(project,bin,rect,false);
  save();
  writeFileSync(join(work,"regions-reopened.json"),JSON.stringify(report.reopened.regions));
  checkPlacement(work,bin);
  const after=reviewRouting(work,base,work);
  Object.assign(report,{candidate:hash(join(project,pcb)),sourceUnchanged:hash(source)===report.original,
    native:after.nativeDrc,netMatch:after.netMatch,counts:after.counts,drc:after.drcErrors,
    padErrors:after.padErrors,regionsVerified:after.regionsVerified,failures:after.failures});
  Object.assign(report,assessPour(work,report));
  save();
  return {work,report};
}

export function verifyPour(report,text){
  const saved=new Map();
  for(const line of text.split(/\r?\n/)){
    if(!line.startsWith('{"type":"POUR"'))continue;
    const [head,body]=line.split("||");
    if(body&&body!=="|")saved.set(JSON.parse(head).id,JSON.parse(body.replace(/\|$/,"")));
  }
  return saved.size===2&&[1,2].every(layer=>{
    const id=report.created.borders.find(p=>p.layer===layer)?.id;
    const item=saved.get(id);
    if(!id||item?.layerId!==layer||item.netName!=="GND"||item.keepIsland!==false||
      item.pourType?.pourType!=="SOLID"||JSON.stringify(item.path)!==JSON.stringify([report.rect]))return false;
    const count=state=>state.fills.find(p=>p.parent===id&&p.layer===layer)?.count;
    return report.reopened.borders.some(p=>p.id===id&&p.layer===layer)&&
      count(report.created)>0&&count(report.created)===count(report.reopened);
  });
}

export function spacingGroups(findings){
  const groups={};
  for(const row of findings.filter(f=>f.code==="D001")){
    const match=/^(track|via|pad) .* mil from (track|via|pad) /.exec(row.msg);
    const key=match?match.slice(1).sort().join("-"):"other";
    groups[key]=(groups[key]??0)+1;
  }
  return groups;
}

export function assessPour(work,report){
  const readLocal=name=>read(join(work,name+".json"));
  const after=readLocal("route-review"),pcb=join(work,"C3Climate.eprj3","pcb","PCB1.epcb2");
  const fillsVerified=report.candidate===hash(pcb)&&verifyPour(report,readFileSync(pcb,"utf8"));
  return {...report,fillsVerified,spacing:spacingGroups(readLocal("drc-review").findings),
    netcheck:readLocal("netcheck-review").summary,pins:after.nativePins,antennaHits:after.antennaConflicts.length,
    fingerprint:after.scope.fingerprint,placementMatches:after.placement.placementMatches};
}

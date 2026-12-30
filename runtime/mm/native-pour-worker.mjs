import {copyFileSync,readdirSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
import {reviewPour} from "./pour-review.mjs";
import {snapshot} from "./native-net-snapshot.mjs";
import {compareNative,alignCarrierIds} from "./native-netdiff.mjs";
const require=createRequire(import.meta.url);
const root=resolve(process.argv[2]);
const scripts=resolve(process.argv[3],"scripts");
const cli=require(join(scripts,"lib","cli.js"));
const bin=cli.findCli(process.argv[4]);
if(!bin)throw Error("LCEDA Pro CLI unavailable");
const read=file=>JSON.parse(readFileSync(join(root,file),"utf8"));
const {board,name}=read("design.json");
const report=read("build-report.json");
if(name!=="ThermoCarrier"||board.layers!==2||report.drc.errors||report.pcb.rats||!report.netcheck.match||report.drc.counts.pours)
  throw Error("Expected routed two-layer candidate without pours");
const work=process.argv[5]?resolve(process.argv[5]):root;
const project=join(work,"candidate.eprj3");
function clone(src,dst){
  mkdirSync(dst);
  for(const item of readdirSync(src,{withFileTypes:true})){
    if(item.name===".tmp")continue;
    const a=join(src,item.name),b=join(dst,item.name);
    if(item.isDirectory())clone(a,b);
    else if(item.isFile())copyFileSync(a,b);
  }
}
clone(join(root,name+".eprj3"),project);
console.log(work);
const {sch,pcb,check}=snapshot(bin,project,cli);
const initial=compareNative(sch,pcb,check);
writeFileSync(join(work,"before-sync.json"),JSON.stringify(initial,null,2));
const file=join(project,"pcb","PCB1.epcb2");
const source=readFileSync(file,"utf8");
const aligned=alignCarrierIds(source,sch,pcb,check);
writeFileSync(join(work,"before-sync.epcb2"),source);
writeFileSync(file,aligned);
const ready=`
    await eda.dmt_Project.waitForReady();
    let boards;
    for(let i=0;i<40;i++){
      boards=await eda.dmt_Pcb.getAllPcbsInfo();
      if(boards?.length)break;
      await new Promise(r=>setTimeout(r,500));
    }
    if(boards?.length!==1)throw Error("Expected one board");
    await eda.dmt_EditorControl.openDocument(boards[0].uuid);
    await new Promise(r=>setTimeout(r,1500));
`;
function run(code){
  const session=cli.openProject(bin,project);
  try{return cli.invoke(bin,session,ready+code,{timeout:90000})}
  finally{cli.closeSession(bin,session)}
}
const result=run(`
    const before=await eda.pcb_Drc.checkDetailed({includeGroups:false});
    const polygon=eda.pcb_MathPolygon.createPolygon(["R",20,${board.height-20},${board.width-40},${board.height-40},0,0]);
    const pour=await eda.pcb_PrimitivePour.create("GND",1,polygon,"solid",false,"MakerMind GND",5,10,false);
    const id=pour.getState_PrimitiveId();
    await new Promise(r=>setTimeout(r,600));
    const border=await eda.pcb_PrimitivePour.get(id);
    const filled=await border.rebuildCopperRegion();
    await eda.pcb_Document.save();
    return {id,filled:!!filled,before};
`);
writeFileSync(join(work,"native.json"),JSON.stringify(result));
console.log(result.id,result.filled,result.before.state,result.before.totalCount);
const final=snapshot(bin,project,cli);
const diff=compareNative(final.sch,final.pcb,final.check);
writeFileSync(join(work,"after-sync.json"),JSON.stringify(diff,null,2));
const drc=final.check;
writeFileSync(join(work,"native-drc.json"),JSON.stringify(drc,null,2));
console.log(drc.state,drc.totalCount,drc.failedItems,JSON.stringify(drc.violations?.[0])?.slice(0,300));


const review=reviewPour(work,scripts);
writeFileSync(join(work,"pour-review.json"),JSON.stringify(review,null,2));
console.log(review.fill,review.verified);
if(!review.verified)process.exitCode=1;

import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve,join} from "node:path";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {placedInput,appendPlanePreview} from "../runtime/mm/c3-independent-route.mjs";
import {cli,officialScripts} from "../runtime/mm/c3-tools.mjs";
import {routeInput} from "../runtime/mm/layout-score.mjs";
import {scoreNativeC3} from "../runtime/mm/c3-community-score.mjs";
import {previewGround} from "../runtime/mm/c3-pour.mjs";
import {antennaRegions} from "../runtime/mm/c3-regions.mjs";
import {createHash} from "node:crypto";
import {buildDesignConstraints,evaluateCandidate,verifyNativeBoard,exportStrategyEvidence} from "../runtime/mm/design-loop.mjs";
const hash=p=>createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const base=resolve(process.argv[2]),bin=cli.findCli(process.argv[3]);
const read=name=>JSON.parse(fs.readFileSync(join(base,name+".json")));
const zone=read("placement").antennaKeepoutMil,board=read("design").board;
const dir=fs.mkdtempSync(resolve("local-data/Preview-GND-")),project=join(dir,"C3Climate.eprj3"),file=join(project,"pcb","PCB1.epcb2");
console.log(dir);
const source=join(base,"C3Climate.eprj3","pcb","PCB1.epcb2"),original=hash(source);
fs.cpSync(join(base,"C3Climate.eprj3"),project,{recursive:true,filter:p=>!p.endsWith(".tmp")});
const input=placedInput(file,zone);
const constraints=buildDesignConstraints({layers:board.layers,climate:true,zone,original,clearanceMil:10});
input.ground_plane=constraints.strategies.plane;
const result=await routeInput(input,dir,undefined,180000);
const parent=process.argv[4];
let stitches=[];
if(parent){
 const prior=JSON.parse(fs.readFileSync(join(parent,"routing-result.json")));
 const pcb=join(parent,"C3Climate.eprj3","pcb","PCB1.epcb2");
 const review=JSON.parse(fs.readFileSync(join(parent,"preview-only.json")));
 if(review.pour.candidate!==hash(pcb)||prior.search.inputHash!==result.search.inputHash||
    JSON.stringify([prior.previewTracks,prior.previewVias])!==JSON.stringify([result.previewTracks,result.previewVias]))
    throw Error("修复检查点和当前输入不一致");
 const ground=analyzeGround(pcb);
 if(ground.status!=="disconnected"||!ground.proposedVias.length)throw Error("没有可用的跨层连接点");
 stitches=ground.proposedVias;
}
appendPlanePreview(file,result);
if(stitches.length){
 const writer=createRequire(import.meta.url)(join(officialScripts,"lib","eprj3.js"));
 let ticket=writer.maxTicketOfLines(writer.readLines(file));
 writer.appendLines(file,stitches.map(({at:[x,y],diameter,drill})=>writer.pcbViaLine({
    netName:"GND",x,y,viaDiameter:diameter,holeDiameter:drill,ticketBase:++ticket})));
}
function analyzeGround(pcb){
 const script=fileURLToPath(new URL("../runtime/mm/ground-analysis.py",import.meta.url));
 const python=process.env.MAKERMIND_PYTHON||join(process.env.LOCALAPPDATA,"Programs","Python","Python313","python.exe");
 return JSON.parse(execFileSync(python,["-I","-X","utf8",script,pcb],{encoding:"utf8",timeout:30000}));
}
const native=createRequire(import.meta.url)(join(officialScripts,"lib","drc.js")).pcbGeometry(file);
const score=await scoreNativeC3(native,dir,read("placement").place,true);
console.log(Object.keys(result.report.signalOpens),score.metrics);
antennaRegions(dir,bin,zone,true);
const pour=await previewGround(project,bin,board,zone);
fs.writeFileSync(join(dir,"preview-only.json"),JSON.stringify({score,pour,productionEligible:false},null,2));
console.log("fills",pour.fillsVerified);
const evidence={parent,stitches,constraints,original,sourceUnchanged:original===hash(source),search:result.search};
try{
 try{evidence.ground=analyzeGround(file)}catch(error){evidence.ground={status:"unknown",reason:error.message}}
 const audit=verifyNativeBoard(bin,project,cli);
 evidence.audit=audit;
 const checks={...audit.checks,signalsConnected:Object.keys(result.report.signalOpens).length===0,
  noShorts:result.report.shorts.length===0};
 if(evidence.ground.status==="disconnected")checks.groundConnected=false;
 if(!pour.fillsVerified)checks.groundConnected=false;
 evidence.rating=evaluateCandidate({stage:"final",fingerprint:constraints.fingerprint,checks});
 console.log("Native",audit.diff.nativeState,audit.diff.violations?.length,evidence.rating.blockers);
}catch(error){evidence.error=error.message;console.error(error.message)}
exportStrategyEvidence(join(dir,"evaluation.json"),evidence);
const opened=JSON.parse(execFileSync(bin,["open","--path",join(project,"C3Climate.eprj3"),"--no-headless","--mode","online"],{encoding:"utf8"}));
console.log(opened.value);
console.log(cli.invoke(bin,opened.value.sessionId,`
await eda.dmt_Project.waitForReady();
let board;
for(let i=0;i<40&&!board;i++){
  board=(await eda.dmt_Pcb.getAllPcbsInfo())?.[0];
  if(!board)await new Promise(r=>setTimeout(r,500));
}
if(!board)throw Error("PCB 加载未完成");
const tab=await eda.dmt_EditorControl.openDocument(board.uuid);
await eda.dmt_EditorControl.activateDocument(tab);
await eda.dmt_EditorControl.waitForDocumentReady(tab,30000);
await eda.pcb_Document.zoomToBoardOutline();
return [(await eda.pcb_PrimitiveLine.getAll()).length,(await eda.pcb_PrimitiveVia.getAll()).length,(await eda.pcb_PrimitivePour.getAll("GND")).length];`));



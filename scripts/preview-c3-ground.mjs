import fs from "node:fs";
import {resolve,join} from "node:path";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {placedInput,appendPlanePreview} from "../runtime/mm/c3-independent-route.mjs";
import {cli,officialScripts} from "../runtime/mm/c3-tools.mjs";
import {routeInput} from "../runtime/mm/layout-score.mjs";
import {scoreNativeC3} from "../runtime/mm/c3-community-score.mjs";
import {previewGround} from "../runtime/mm/c3-pour.mjs";
import {antennaRegions} from "../runtime/mm/c3-regions.mjs";
const base=resolve(process.argv[2]),bin=cli.findCli(process.argv[3]);
const read=name=>JSON.parse(fs.readFileSync(join(base,name+".json")));
const zone=read("placement").antennaKeepoutMil,board=read("design").board;
const dir=fs.mkdtempSync(resolve("local-data/Preview-GND-")),project=join(dir,"C3Climate.eprj3"),file=join(project,"pcb","PCB1.epcb2");
console.log(dir);
fs.cpSync(join(base,"C3Climate.eprj3"),project,{recursive:true,filter:p=>!p.endsWith(".tmp")});
const input=placedInput(file,zone);
input.ground_plane="GND";
const result=await routeInput(input,dir,undefined,180000);
appendPlanePreview(file,result);
const native=createRequire(import.meta.url)(join(officialScripts,"lib","drc.js")).pcbGeometry(file);
const score=await scoreNativeC3(native,dir,read("placement").place,true);
console.log(Object.keys(result.report.signalOpens),score.metrics);
antennaRegions(dir,bin,zone,true);
const pour=await previewGround(project,bin,board,zone);
fs.writeFileSync(join(dir,"preview-only.json"),JSON.stringify({score,pour,productionEligible:false},null,2));
console.log("fills",pour.fillsVerified);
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



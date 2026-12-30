import {test} from "node:test";
import assert from "node:assert/strict";
import {climateShellJob,componentSize} from "./c3-shell.mjs";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {runCadWorker} from "./cross-domain.mjs";
const text='{"type":"POLY"}||{"path":["R",0,1700,2200,1700,0,0],"polyType":"BOARD_OUTLINE"}|';
function snapshot(){
  const positions={J1:[350,850],J2:[1100,206],SW1:[200,180],SW2:[1990,180],SW3:[1990,600],U1:[170,1540]};
  return {placement:Object.entries(positions).map(([ref,xy])=>({ref,layer:1,at:[...xy,0],pads:[]})),
    pcb:{components:[{props:{Designator:"J1"}},{props:{Designator:"U1","3D Model Title":"DFN-H1.0-P0.5"}}]}};
}
test("moving the key changes only its own opening",()=>{
  const n=snapshot(),a=climateShellJob(text,n);
  n.placement.find(c=>c.ref==="SW3").at[0]=210;
  const b=climateShellJob(text,n);
  assert.equal(b.parameters.cutouts.find(c=>c.id==="SW3").xMm,-22.606);
  assert.deepEqual(a.parameters.cutouts.filter(c=>c.id!=="SW3"),b.parameters.cutouts.filter(c=>c.id!=="SW3"));
  assert.equal(b.heights[0].heightMm,null);
  assert.equal(b.heights[1].heightMm,1);
});
test("height changes drive enclosure depth and reversed USB is rejected",()=>{
  const n=snapshot();
  n.pcb.components[1].props["3D Model Title"]="PART-H12.0";
  assert.equal(climateShellJob(text,n).parameters.innerHeightMm,17.1);
  n.placement.find(c=>c.ref==="J2").at[2]=180;
  assert.throws(()=>climateShellJob(text,n),/USB-C/);
});
test("datasheet height requires a matching SKU and model, never package alone",()=>{
  const props={Designator:"R13","3D Model Title":"R0603","Supplier Part":"C25804","Manufacturer Part":"0603WAF1002T5E"};
  assert.equal(componentSize(props).heightMm,.55);
  assert.equal(componentSize({...props,"Manufacturer Part":"other"}).heightMm,null);
  assert.equal(componentSize({...props,"Supplier Part":""}).heightMm,null);
});
test("module body follows rotated native model offset, not just the footprint origin",()=>{
  const n=snapshot();
  n.placement.push({ref:"U2",layer:1,at:[1100,850,90],pads:[]});
  n.pcb.components.push({props:{Designator:"U2","Supplier Part":"C2838502","Manufacturer Part":"ESP32-C3-MINI-1-N4",
    "3D Model Transform":"519.684,653.542,0,0,0,0,0,106.89,0"}});
  const [box]=climateShellJob(text,n).parameters.envelopes;
  assert.equal(box.xMm,-2.715);
  assert.equal(box.yMm,0);
  assert.equal(box.heightMm,2.55);
  assert.equal(box.angle,90);
});
test("bound switch and header include tolerance, travel and four real pin locations",()=>{
  const n=snapshot();
  n.pcb.components[0].props={Designator:"J1","Supplier Part":"C2905435","Manufacturer Part":"KH-2.54PH180-1X4P-L11.5",
    "3D Model Transform":"400.3929,98.425,0,0,0,0,0,0,-118.11"};
  n.placement[0].pads=[200,300,400,500].map((x,i)=>({num:String(i+1),at:[x,850]}));
  n.pcb.components.push({props:{Designator:"SW1","Supplier Part":"C318884","Manufacturer Part":"TS-1187A-B-A-B",
    "3D Model Transform":"255.905,204.76337,0,0,0,0,0,0,0"}});
  const {envelopes,pinTails,actuators}=climateShellJob(text,n).parameters;
  assert.deepEqual(envelopes.map(b=>b.heightMm),[8.9,1.55]);
  assert.equal(pinTails.length,4);
  assert.equal(pinTails[0].belowBoardMm,1.6);
  assert.equal(pinTails[0].xMm,-22.86);
  assert.deepEqual(actuators[0].travelMm,[.1,.3]);
});
test("a blocked support row moves inwards while respecting all pad centres",()=>{
  const n=snapshot();
  n.placement[0].pads=[3,6,9,12].map(x=>({at:[x/.0254,3/.0254]}));
  const [support]=climateShellJob(text,n).parameters.standoffs;
  assert.ok(support.yMm>-18.59);
  for(const x of [3,6,9,12])assert.ok(Math.hypot(support.xMm+27.94-x,support.yMm+18.59)>3);
});
test("STEP readback checks upper stop, guide interference and worst case key travel",async()=>{
  const n=snapshot();
  for(const Designator of ["SW1","SW2","SW3"])n.pcb.components.push({props:{Designator,
    "Supplier Part":"C318884","Manufacturer Part":"TS-1187A-B-A-B","3D Model Transform":"255.905,204.76337,0,0,0,0,0,0,0"}});
  const job=climateShellJob(text,n);
  async function check(){
    const outDir=mkdtempSync(join(tmpdir(),"mm-caps-"));
    const jobPath=join(outDir,"job.json");
    writeFileSync(jobPath,JSON.stringify({...job,outDir}));
    const {result}=await runCadWorker({jobPath,outDir,nodeExecutable:process.execPath,
      workerScript:fileURLToPath(new URL("./cad-worker.mjs",import.meta.url))});
    assert.ok(result?.ok,result?.error?.message);
    assert.match(readFileSync(join(outDir,"keycaps.step"),"utf8"),/ISO-10303-21/);
    return result;
  }
  const good=await check();
  assert.equal(good.passed,true);
  assert.equal(good.readback.keycaps.items.length,3);
  for(const k of good.readback.keycaps.items){
    assert.ok(Math.abs(k.radialMm-.25)<.001&&Math.abs(k.strokeMm-.55)<.001);
    assert.ok(k.retentionMm3>.001&&k.guideMm3<.001);
  }
  const [a,b,c]=job.parameters.keycaps;
  a.barrelMm=6.7;
  b.strokeMm=.2;
  c.flangeDiameterMm=6.1;
  const bad=await check();
  assert.equal(bad.passed,false);
  assert.deepEqual(bad.readback.keycaps.items.map(k=>k.passed),[false,false,false]);
});
test("USB cable sweep distinguishes a recessed socket from a narrow wall aperture",async()=>{
  const n=snapshot(),j=n.placement.find(p=>p.ref==="J2");
  n.pcb.components.push({props:{Designator:"J2",Footprint:"test","Supplier Part":"C165948",
    "Manufacturer Part":"TYPE-C-31-M-12"}});
  const pcb=[text,'{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"test"}|',
    ...[-114.17,114.17].map(x=>'{"type":"FILL"}||{"layerId":12,"path":[["CIRCLE",'+x+',47.465,11.811]]}|')].join("\n");
  assert.throws(()=>climateShellJob(text,n),/定位孔/);
  async function run(y,narrow=false){
    j.at[1]=y;
    const outDir=mkdtempSync(join(tmpdir(),"mm-usb-"));
    const jobPath=join(outDir,"job.json"),job=climateShellJob(pcb,n,outDir);
    if(narrow)Object.assign(job.parameters.frontPort,{widthMm:12,heightMm:5.4});
    writeFileSync(jobPath,JSON.stringify(job));
    const {result}=await runCadWorker({jobPath,outDir,nodeExecutable:process.execPath,
      workerScript:fileURLToPath(new URL("./cad-worker.mjs",import.meta.url))});
    assert.ok(result?.ok,result?.error?.message);
    assert.equal(result.passed,!narrow&&y===180.5);
    return result.readback.usbAccess;
  }
  const old=await run(206),fixed=await run(180.5),narrow=await run(180.5,true);
  assert.equal(old.edgeErrorMm,.648);
  assert.ok(old.pcbMm3>5&&old.wallMm3<.001);
  assert.equal(fixed.boardGapMm,.3897);
  assert.ok(narrow.wallMm3>41&&narrow.pcbMm3<.001);
});

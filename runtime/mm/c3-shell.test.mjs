import {test} from "node:test";
import assert from "node:assert/strict";
import {climateShellJob,componentSize} from "./c3-shell.mjs";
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

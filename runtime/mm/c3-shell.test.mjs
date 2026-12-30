import {test} from "node:test";
import assert from "node:assert/strict";
import {climateShellJob} from "./c3-shell.mjs";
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

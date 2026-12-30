import test from "node:test";
import assert from "node:assert/strict";
import {freeroutingDsn} from "./freerouting-dsn.mjs";

const pad={id:"U2.49#0",designator:"U2",pad_num:"49",net:"GND",layer_id:1,pad_type:"SMD",
  pad_shape:"RECT",angle_deg:0,width_mm:0.5,height_mm:0.6,x_mm:4.659884,y_mm:6.1};
const input={bounds_mm:[0,0,55.88,43.18],keepouts_mm:[[20.32,37.465,35.56,43.18]],lines:[],vias:[],
  pads:[pad,{...pad,id:"U2.49#1",x_mm:5.659884},{...pad,id:"U2.7#2",pad_num:"7",net:"",x_mm:7},
    {...pad,id:"J1.2#3",designator:"J1",pad_num:"2",net:"SDA",layer_id:12,pad_type:"TH",x_mm:10}]};
test("DSN coordinates in um and return SES in nm, layer guards and fixed positions",()=>{
  const {dsn,manifest}=freeroutingDsn(input);
  assert.ok(dsn.includes("(resolution um 1000)"));
  assert.ok(dsn.includes("(place \"U2\" 4659.884 6100 front 0 (lock_type position))"));
  assert.equal(manifest.sesUnitsPerMm*pad.x_mm,4659884);
  assert.ok(dsn.includes("(boundary (path pcb 0 0 0 55880 0 55880 43180 0 43180 0 0))"));
  for(const layer of ["F.Cu","B.Cu"]){
    assert.ok(dsn.includes("(rect "+layer+" 20320 37465 35560 43180)"));
    assert.ok(dsn.includes("(rect "+layer+" -250 -300 250 300)"));
  }
  assert.equal(dsn.match(/\(keepout /g).length,10);
  assert.ok(dsn.includes("(width 508) (clearance 254)"));
  assert.ok(dsn.includes("(width 254) (clearance 254)"));
  assert.equal(manifest.rules.via.drillMil,12);
});
test("physical duplicates and netless copper retained without phantom electrical nets",()=>{
  const {dsn,manifest}=freeroutingDsn(input);
  assert.equal(manifest.nets,2);
  assert.equal(manifest.pads.length,4);
  assert.equal(new Set(manifest.pads.map(p=>p.pin)).size,4);
  assert.ok(dsn.includes('(net "GND" (pins U2-P1 U2-P2))'));
  assert.ok(!dsn.includes("U2-P3"));
  assert.equal(dsn.match(/\(pin /g).length,4);
  assert.equal(manifest.productionEligible,false);
});
test("unsupported geometry and missing zones stop the export",()=>{
  for(const change of [{keepouts_mm:[]},{vias:[{}]},{lines:[{}]},{pads:[pad,pad]},
    {pads:[{...pad,angle_deg:90}]},{pads:[{...pad,pad_shape:"OVAL"}]}])
    assert.throws(()=>freeroutingDsn({...input,...change}));
});

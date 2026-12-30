import {test} from "node:test";
import assert from "node:assert/strict";
import {groundBridge} from "./c3-tools.mjs";
const rules={antenna:[800,800,990,990],clearanceMil:10};
const line={netName:"GND",layerId:1,startX:50,startY:100,endX:100,endY:100,width:10};
const via={netName:"GND",viaType:"NORMAL",centerX:450,centerY:250,viaDiameter:24,holeDiameter:12};
const text=[["LINE",line],["VIA",via]].map(([type,p],ticket)=>JSON.stringify({type,ticket})+"||"+JSON.stringify(p)).join("|\n");
const geo={pours:[],outlinePts:[1,2,3,4],outline:{x1:0,y1:0,x2:1000,y2:1000},
  tracks:[{net:"GND",layer:1,x1:50,y1:100,x2:100,y2:100,width:10}],
  vias:[{net:"GND",x:450,y:250,width:24,hole:12}],
  pads:[{ref:"X",num:"2",x:50,y:100,w:20,h:20,layer:1,net:"GND"}]};
test("bridge retains original records and connects to an existing through via",()=>{
  const r=groundBridge(text,geo,["X.2"],rules);
  assert.equal(r.edits.length,1);
  assert.ok(r.text.startsWith(text+"|\n"));
  const rows=r.text.split("|\n").map(l=>JSON.parse(l.split("||")[1]));
  assert.equal(rows.at(-1).viaDiameter,24);
  assert.deepEqual(r.edits[0].route.at(-1).b,[450,250]);
  assert.equal(r.edits[0].route.at(-1).layer,2);
});
test("no eligible repair on poured or obstructed board",()=>{
  for(const g of [{...geo,pours:[{}]},{...geo,tracks:[...geo.tracks,{net:"SDA",layer:2,x1:300,y1:0,x2:300,y2:1000,width:8}]}])
    assert.deepEqual(groundBridge(text,g,["X.2"],rules),{text,edits:[]});
});

test("two top ground pads can reconnect without vias while respecting the keepout",()=>{
  const board={...geo,vias:[],pads:[...geo.pads,{...geo.pads[0],ref:"Y",x:175,y:180}]};
  const input=text.split("|\n")[0];
  const r=groundBridge(input,board,["X.2","Y.2"],rules);
  assert.equal(r.edits.length,1);
  assert.ok(r.edits[0].route.every(t=>t.layer===1));
  assert.ok(!r.text.includes("VIA"));
  assert.equal(groundBridge(input,board,["X.2","Y.2"],{...rules,antenna:[110,0,120,300]}).edits.length,0);
});

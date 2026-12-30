import test from "node:test";
import assert from "node:assert/strict";
import {placementPressure} from "./placement-pressure.mjs";

const rules={minWidth:.2,minClearance:.2};
const body=(ref,x,y,width,height,angle=0,layer=1)=>({ref,x,y,width,height,angle,layer});
const pad=(ref,x,y,net="A",layer=1)=>({ref,pin:1,x,y,net,layer});
function board(){
  return {width:14,height:10,parts:[body("J1",1,5,1,1),body("J2",13,5,1,1)],
    pads:[pad("J1",2,5),pad("J2",12,5)]};
}
test("absolute terminal positions, not part centroids, set the pressure baseline",()=>{
  const b=board(),original=structuredClone(b),result=placementPressure(b,rules);
  assert.equal(result.lengthMm,10);
  assert.deepEqual(result.conflicts,[]);
  assert.equal(result.escapes[0].open.length,8);
  assert.deepEqual(b,original);
  b.pads[1].x=9;
  assert.equal(placementPressure(b,rules).lengthMm,7);
});
test("rotating a body changes the projected crossing on its own face only",()=>{
  const b=board(),u=body("U",7,3.5,4,.5);
  b.parts.push(u);
  const normal=placementPressure(b,rules);
  u.angle=90;
  const blocked=placementPressure(b,rules);
  assert.ok(blocked.cost>normal.cost);
  assert.ok(blocked.conflicts.some(x=>x.code==="BODY"&&x.refs.includes("U")));
  u.layer=2;
  assert.ok(placementPressure(b,rules).cost<blocked.cost);
  u.throughHole=true;
  assert.equal(placementPressure(b,rules).cost,blocked.cost);
});
test("two projected nets exhaust a throat that accommodates one",()=>{
  const b=board();
  b.parts.push(body("T",7,3.6,2,2),body("B",7,6.4,2,2));
  const one=placementPressure(b,rules);
  assert.ok(one.channels[0].bottleneck.slack>0);
  b.pads.push(pad("P1",2,5.05,"B"),pad("P2",12,5.05,"B"));
  const two=placementPressure(b,rules);
  assert.ok(two.conflicts.some(x=>x.code==="CHANNEL"&&x.net==="B"));
  assert.equal(two.channels[0].bottleneck.nets.length,2);
  assert.ok(Math.abs(two.channels[0].bottleneck.required-1)<1e-7);
  b.parts[3].y+=.2;
  const exact=placementPressure(b,rules);
  assert.ok(!exact.conflicts.some(x=>x.code==="CHANNEL"));
  assert.ok(exact.cost<two.cost);
});
test("a keepout touching the pad blocks its escapes, moving it off layer restores them",()=>{
  const b=board(),z=body("RF",2,5,1,1);
  const q={...rules,keepouts:[z]};
  const bad=placementPressure(b,q);
  assert.ok(bad.conflicts.some(x=>x.code==="ESCAPE"&&x.actual===0));
  assert.ok(bad.conflicts.some(x=>x.code==="KEEPOUT"));
  z.layer=2;
  assert.equal(placementPressure(b,q).escapes[0].open.length,8);
});
test("plane pads still cast shadows and disconnected planes do not add demand",()=>{
  const b=board();
  b.pads.push(pad("U",2.6,5,"GND"),pad("V",7,8,"GND"));
  const result=placementPressure(b,{...rules,planes:{GND:{layers:[1,2]}}});
  assert.equal(result.edges.length,1);
  assert.ok(result.escapes[0].blockedBy.includes("U"));
});
test("multi-terminal tree cost is independent of pad order",()=>{
  const b=board();
  b.pads.push(pad("J3",7,5));
  const a=placementPressure(b,rules);
  b.pads.reverse();
  assert.deepEqual(a.edges,placementPressure(b,rules).edges);
  assert.equal(a.lengthMm,10);
  assert.equal(a.edges.length,2);
});
test("absent constraints or terminal geometry is an explicit finite penalty",()=>{
  const b=board();
  for(const r of [placementPressure(b,{}),placementPressure({...b,pads:[]},rules)]){
    assert.ok(Number.isFinite(r.cost)&&r.cost>placementPressure(b,rules).cost);
    assert.equal(r.conflicts[0].code,"MISSING_GEOMETRY");
  }
});

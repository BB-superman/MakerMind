import test from "node:test";
import assert from "node:assert/strict";
import {refinePlacement} from "./placement-refine.mjs";
import {placementPressure} from "./placement-pressure.mjs";

const rules={minWidth:.2,minClearance:.2,locks:[{ref:"J1"},{ref:"J2"}]};
const part=(ref,x,y,width=1,height=1,angle=0)=>({ref,x,y,width,height,angle,layer:1});
const pad=(ref,x,y,net="A")=>({ref,x,y,net,layer:1,pin:1});
const board=()=>({width:14,height:10,parts:[part("J1",1,5),part("J2",13,5)],
  pads:[pad("J1",2,5),pad("J2",12,5)]});
function move(b,ref,x,y,angle){
  const next=structuredClone(b),p=next.parts.find(p=>p.ref===ref);
  for(const q of next.pads.filter(q=>q.ref===ref)){
    q.x+=x-p.x;
    q.y+=y-p.y;
  }
  Object.assign(p,{x,y,angle});
  return next;
}
test("a crossing obstruction rotates in place when translation is illegal",()=>{
  const b=board();
  b.parts.push(part("U",7,3.5,4,.5,90));
  const original=structuredClone(b);
  const options={move:(b,ref,x,y,a)=>x===7&&y===3.5?move(b,ref,x,y,a):null};
  const result=refinePlacement(b,rules,options);
  assert.equal(result.board.parts[2].angle,180);
  assert.equal(result.improvements,1);
  assert.ok(result.cost<placementPressure(b,rules).cost);
  assert.deepEqual(result.pressure,placementPressure(result.board,rules));
  assert.deepEqual(b,original);
  assert.deepEqual(result,refinePlacement(b,rules,options));
});
test("one outward step opens a shared channel while the other side stays locked",()=>{
  const b=board();
  b.parts.push(part("T",7,3.6,2,2),part("B",7,6.4,2,2));
  b.pads.push(pad("P1",3,5.05,"B"),pad("P2",11,5.05,"B"));
  const result=refinePlacement(b,{...rules,locks:[...rules.locks,{ref:"T"}]},{move,limit:1});
  assert.ok(result.board.parts[3].y>6.4);
  assert.deepEqual(result.pressure.conflicts,[]);
  assert.equal(result.improvements,1);
});
test("invalid moves count toward the budget and never include locked refs",()=>{
  const b=board();
  let calls=0;
  const result=refinePlacement(b,{...rules,locks:[{ref:"J1"}]},{limit:3,move(_,ref){
    assert.equal(ref,"J2");calls++;return null;
  }});
  assert.equal(calls,3);
  assert.equal(result.attempts,3);
  assert.equal(result.board,b);
});
test("zero attempts and fully locked layouts leave the input alone",()=>{
  for(const [locks,limit] of [[[],0],[rules.locks,10]]){
    const b=board(),r=refinePlacement(b,{...rules,locks},{limit,move:assert.fail});
    assert.equal(r.attempts,0);
    assert.equal(r.board,b);
  }
});
test("caller score vetoes pressure improvements",()=>{
  const b=board();
  const r=refinePlacement(b,{...rules,locks:[]},{move,score:n=>n===b?1:2});
  assert.equal(r.board,b);
  assert.equal(r.cost,1);
  assert.equal(r.improvements,0);
});
test("a successful step refreshes absolute pads and subsequent priorities",()=>{
  const r=refinePlacement(board(),{...rules,locks:[]},{move,limit:2});
  assert.equal(r.improvements,2);
  assert.ok(Math.abs(r.pressure.lengthMm-9.2)<1e-8);
});
test("abort before or during a move immediately stops search",()=>{
  const controller=new AbortController();
  let calls=0;
  const run=()=>refinePlacement(board(),{...rules,locks:[]},{signal:controller.signal,
    move(){calls++;controller.abort();return null}});
  assert.throws(run,{name:"AbortError"});
  assert.throws(run,{name:"AbortError"});
  assert.equal(calls,1);
});

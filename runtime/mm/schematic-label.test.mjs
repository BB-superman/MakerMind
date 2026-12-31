import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {canonicalSchematic} from "./wish.mjs";
import {physicalWireIslands,wirePointOnSegment} from "../../resources/easyeda/skills/makermind-hardware/scripts/easyeda-topology.mjs";

const sheet=pins=>canonicalSchematic({parts:[{id:"U",ic:"native"}]},
  {parts:[{ref:"U",pins:pins.map(([net,x,y,rotation=180],i)=>({net,num:i+1,sheetAt:[x,y],rotation}))}]});
test("native signal labels line up, grow for long names and stay clear of the pin bank",()=>{
  for(const dir of [0,180]){
    const {wires,ports}=sheet(["EN","SPICLK","LONG_INPUT_BUS"].map((net,i)=>[net,100,200-10*i,dir]));
    assert.deepEqual(ports,[]);
    assert.deepEqual(wires.map(w=>Math.abs(w.points.at(-1)[0]-100)),[40,40,75]);
    assert.ok(wires.every(w=>w.label&&w.points.length===2));
  }
});
test("keep NC exit clear and reject unavoidable shorts",()=>{
  for(const nc of ["NC1","DNC2","N/C"]) assert.equal(sheet([[nc,100,200]]).wires.length,0);
  // The straight stub to the left reaches the other pin's 30-unit exit.
  const {wires:[w]}=sheet([["UART_TX",100,200],["NC",45,200,0]]);
  assert.equal(w.points.length,4);
  assert.ok(w.points[1][0]>75);
  assert.notEqual(w.points.at(-1)[1],200);
  assert.throws(()=>sheet([["TX",100,200],["NC",95,200,0]]),/网络标签未找到安全位置/);
});
test("vertical pin banks turn to horizontal labels on distinct free lanes",()=>{
  for(const rotation of [90,270]){
    const {wires}=sheet(Array.from({length:8},(_,i)=>["D"+i,100+10*i,100,rotation]));
    assert.equal(wires.length,8);
    assert.ok(wires.every(({points:[a,b,c]})=>a[0]===b[0]&&b[1]===c[1]&&b[0]!==c[0]));
    const segs=wires.flatMap(w=>w.points.slice(1).map((p,i)=>({seg:[...w.points[i],...p]})));
    assert.equal(physicalWireIslands(segs).length,8);
  }
});
test("a rotated real pin leaves its symbol outwards and avoids the adjacent body",()=>{
  const parts=[{id:"U",ic:"native"},{id:"R",ic:"native"}];
  const geometry={parts:[
    {ref:"U",bbox:{x1:-20,y1:-5,x2:20,y2:5},place:[100,100,90],
      pins:[{net:"CLK",num:1,at:[30,0],sheetAt:[100,130],rotation:0}]},
    {ref:"R",bbox:{x1:-20,y1:-8,x2:20,y2:8},place:[75,145,0],pins:[]}
  ]};
  const s=canonicalSchematic({parts},geometry,{U:[100,100,90],R:[75,145,0]});
  assert.deepEqual(s.wires[0].points,[[100,130],[100,140],[130,140]]);
});

function compare(sch,geometry) {
  const pins=geometry.parts.flatMap(p=>p.pins.map(({sheetAt:[x,y],num,net})=>({x,y,ref:p.ref+"."+num,net})));
  const segments=sch.wires.flatMap(w=>w.points.slice(1).map((p,i)=>({seg:[...w.points[i],...p],w})));
  const flags=sch.flags.map(({at:[x,y],net})=>({x,y,net}));
  const groups=physicalWireIslands(segments,[...pins,...flags]);
  const found=new Map();
  for(const group of groups){
    const lines=group.map(i=>segments[i]);
    const touches=p=>lines.some(l=>wirePointOnSegment(p,l.seg));
    const labels=[...new Set(lines.filter(l=>l.w.label).map(l=>l.w))];
    const sources=[...labels,...flags.filter(touches)];
    assert.equal(sources.length,1);
    for(const pin of pins.filter(touches))found.set(pin.ref,sources[0].net);
  }
  for(const p of pins)assert.equal(found.get(p.ref),p.net==="NC"?undefined:p.net,p.ref);
  const signals=sch.wires.filter(w=>w.label&&w.points.length<=4);
  const columns=new Map();
  let length=0,bends=0;
  for(const {points} of signals){
    const [x,y]=points[0];
    const pin=pins.find(p=>p.x===x&&p.y===y);
    const key=pin.ref.split(".")[0]+":"+x;
    if(!columns.has(key))columns.set(key,new Set());
    columns.get(key).add(points.at(-1)[0]);
    bends+=points.length-2;
    for(let i=1;i<points.length;i++)length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  }
  return {pins:pins.length,connected:found.size,groups:groups.length,signals:signals.length,length,bends,
    uneven:[...columns.values()].filter(x=>x.size>1).length};
}
const {MM_C3_SOURCE,MM_C3_LABEL_BASE}=process.env;
test("C3 same placement, unchanged pin nets and power rails, reduced signal detours",
  {skip:!MM_C3_SOURCE||!MM_C3_LABEL_BASE},t=>{
    const d=JSON.parse(readFileSync(join(MM_C3_LABEL_BASE,"design.json")));
    const g=JSON.parse(readFileSync(join(MM_C3_SOURCE,"geometry.json")));
    const {place}=d.sch;
    for(const p of g.parts)for(const pin of p.pins)pin.sheetAt=pin.sheetAt.map((v,i)=>v+place[p.ref][i]-p.place[i]);
    const s=canonicalSchematic(d,g,place);
    assert.deepEqual(s.ports,[]);
    assert.deepEqual(s.flags,d.sch.flags);
    const fixed=sch=>sch.wires.filter(w=>!w.label||w.points.length>4);
    assert.deepEqual(fixed(s),fixed(d.sch));
    const before=compare(d.sch,g),after=compare(s,g);
    t.diagnostic(JSON.stringify({before,after}));
    for(const metric of ["pins","connected","groups","signals"])assert.equal(after[metric],before[metric]);
    assert.equal(after.pins,137);
    for(const metric of ["length","bends","uneven"])assert.ok(after[metric]<before[metric]);
  });

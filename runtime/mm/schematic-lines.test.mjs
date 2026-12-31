import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {canonicalSchematic} from "./wish.mjs";
import {mergeRails} from "./schematic-display.mjs";
import {c3Sheet} from "./c3-board.mjs";

function bank(nets,rotation=180){
  const pins=nets.map((net,i)=>({net,num:i+1,rotation,sheetAt:rotation===180?[100,200-10*i]:[100+10*i,200]}));
  return canonicalSchematic({parts:[{id:"U",ic:"native"}]},{parts:[{ref:"U",pins}]});
}
test("shield pins share one explicit ground rail and separate grounds stay distinct",()=>{
  for(const rotation of [180,270,90]){
    const s=bank(["GND","GND","GND","GND","AGND","NC"],rotation);
    assert.deepEqual(s.flags.map(f=>f.net),["GND","AGND"]);
    assert.equal(s.ports.length,0);
    assert.ok(s.wires.every(w=>w.label===false));
    assert.ok(s.wires.filter(w=>w.net==="GND").length>=7);
  }
});
test("dense signal labels stay outside adjacent supply rows on either side",()=>{
  for(const names of [["VSS","SDA","SCL","WR","SN","RX"],["SDA","SCL","WR","SN","RX","GND"],
    ["VSS","SDA","SCL","WR","SN","RX","GND"]]){
    const s=bank(names);
    assert.deepEqual(s.ports,[]);
    const signal=s.wires.filter(w=>w.label);
    assert.equal(signal.length,5);
    const ys=signal.map(w=>w.points.at(-1)[1]).sort((a,b)=>a-b);
    assert.ok(ys.every((y,i)=>!i||y-ys[i-1]>=10));
    for(const w of s.wires.filter(w=>!w.label)) assert.ok(!ys.includes(w.points[0][1]));
  }
});
test("facing ground symbols and supply bars have clear space above each other",()=>{
  for(const nets of [["GND","VBUS","NC","CC1"],["GND","GND","3V3"],["GND","GND","GND","NRST","3V3"]]){
    const s=bank(nets);
    for(const flag of s.flags){
      const [x,y]=flag.at;
      const region=flag.kind==="down"?[x-10,y-20,x+10,y]:[x-12,y,x+12,y+20];
      for(const w of s.wires.filter(w=>w.net!==flag.net)){
        for(let i=1;i<w.points.length;i++){
          const [a,b]=w.points[i-1],[c,d]=w.points[i];
          assert.ok(Math.max(a,c)<region[0]||Math.min(a,c)>region[2]||Math.max(b,d)<region[1]||Math.min(b,d)>region[3]);
        }
      }
    }
  }
});
test("native WIRE merge joins endpoint branches, not crossings or disconnected namesakes",()=>{
  const entries=[];
  for(const [id,net,x1,y1,x2,y2] of [["a","GND",0,0,20,0],["b","GND",20,0,20,10],
    ["c","GND",10,-10,10,10],["d","SCL",20,0,30,0],["e","GND",80,40,100,40]]){
    entries.push({head:{id,type:"WIRE"},body:{}},
      {head:{type:"LINE"},body:{lineGroup:id,startX:x1,startY:y1,endX:x2,endY:y2}},
      {head:{type:"ATTR"},body:{parentId:id,key:"NET",value:net}});
  }
  const updates=mergeRails(entries,{flags:[{net:"GND",at:[20,10]}],wires:[]});
  assert.equal(updates.get(entries[3]),null);
  assert.equal(updates.get(entries[4]).lineGroup,"a");
  assert.equal(updates.get(entries[2]),null);
  assert.equal(updates.get(entries[5]),null);
  for(const i of [8,11,14]) assert.equal(updates.get(entries[i]).valueVisible,true);
});
test("C3 measured symbols keep the complete schematic inside distinct compact modules",
 {skip:!process.env.MM_C3_SOURCE},()=>{
  const read=n=>JSON.parse(readFileSync(join(process.env.MM_C3_SOURCE,n+".json")));
  const d=read("design"),g=read("geometry"),place=c3Sheet(d);
  for(const p of g.parts) for(const pin of p.pins) pin.sheetAt=pin.sheetAt.map((v,i)=>v+place[p.ref][i]-p.place[i]);
  const s=canonicalSchematic(d,g,place);
  assert.equal(s.ports.length,0);
  assert.equal(s.flags.filter(p=>p.net==="GND").length,19);
  assert.equal(s.wires.filter(w=>w.label).length,40);
  const boxes=Object.values(s.frames);
  for(const [i,a] of boxes.entries()) for(const b of boxes.slice(i+1))
    assert.ok(a[2]<b[0]||b[2]<a[0]||a[3]<b[1]||b[3]<a[1]);
  for(const [x,y] of s.wires.flatMap(w=>w.points))
    assert.ok(boxes.some(([l,b,r,t])=>x>=l&&x<=r&&y>=b&&y<=t));
});

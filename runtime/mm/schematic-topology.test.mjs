import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {auditWireTopology} from "./schematic-topology.mjs";
import {finishSchematic} from "./schematic-display.mjs";
import {skillsDirectory} from "./skills.mjs";

function wire(id,net,startX,startY,endX,endY) {
  return [{type:"WIRE",id,body:{}},{type:"LINE",id:id+"L",body:{lineGroup:id,startX,startY,endX,endY}},
    ...(net?[{type:"ATTR",id:id+"N",body:{key:"NET",parentId:id,value:net}}]:[])];
}
const cross=[...wire("A","VBUS",140,700,140,740),...wire("B","GND",120,720,160,720)];
test("a bare C3 crossing stays separate until a real terminal lands on both arms",()=>{
  const clear=auditWireTopology(cross,[]);
  assert.equal(clear.groups,2);
  assert.equal(clear.status,"checked");
  const joined=auditWireTopology(cross,[{ref:"U3",pins:[{x:140,y:720,num:1}]}]);
  assert.deepEqual(joined.issues[0].nets,["VBUS","GND"]);
  const text=auditWireTopology([...cross,{type:"ATTR",body:{key:"_NETLABEL_",value:"GND",x:140,y:720}}],[]);
  assert.equal(text.groups,2);
  assert.equal(text.issues[0].type,"ambiguous-marker");
});
test("same-name duplicates remain visible diagnostics, separate rails stay independent",()=>{
  const rails=[...wire("A","GND",0,0,5,0),...wire("B",null,5,0,5,10),...wire("C","GND",30,30,40,30)];
  const result=auditWireTopology(rails,[{power:"GND",x:5,y:10}]);
  assert.equal(result.groups,2);
  assert.deepEqual(result.duplicates,[{wires:["A","B"],net:"GND",count:2}]);
  assert.equal(result.status,"checked");
});
test("true T contacts and collinear overlaps report conflicting names",()=>{
  for(const b of [[5,0,5,10],[5,0,15,0]]) {
    const r=auditWireTopology([...wire("A","VCC",0,0,10,0),...wire("B","GND",...b)],[]);
    assert.equal(r.status,"review");
    assert.deepEqual(r.issues[0].nets,["VCC","GND"]);
  }
});
test("pin-net verification catches opens and wired NCs, rejects ambiguous input",()=>{
  const pins=[{x:0,y:0,num:1},{x:20,y:0,num:2}];
  const r=auditWireTopology(wire("A","SCL",0,0,10,0),[{ref:"U1",pins}],[{id:"U1",pins:{1:"NC",2:"SDA"}}]);
  assert.deepEqual(r.issues.map(i=>i.pin),["U1.1","U1.2"]);
  for(const s of [[],wire("A","SDA",0,0,5,5),wire("A","SDA",0,0,0,0),wire("A",null,0,0,3,0)])
    assert.equal(auditWireTopology(s,[]).status,"review");
});
test("missing pins cannot disappear from the intent comparison",()=>{
  const got=auditWireTopology(wire("A","SDA",0,0,10,0),[{ref:"U",pins:[{x:0,y:0,num:1}]}],
    [{id:"U",pins:{1:"SDA",2:"GND"}}]);
  assert.deepEqual(got.issues,[{type:"missing-pin",pin:"U.2"}]);
});
test("build writes conflict evidence before rejecting an ambiguous handoff",async t=>{
  const root=mkdtempSync(join(tmpdir(),"mm-topology-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,"sch"));
  const E=createRequire(import.meta.url)(join(skillsDirectory(),"easyeda-eprj3-skill/scripts/lib/eprj3.js"));
  const report=join(root,"report.json");
  const data=[{type:"DOCHEAD",id:"P1",body:{docType:"SCH_PAGE"}},
    ...wire("A","GND",0,0,10,0),...wire("B","SDA",10,0,20,0)];
  E.writeLines(join(root,"sch/P1.esch2"),data.map(({type,id,body})=>E.formatRecord({type,id,ticket:1},body)));
  writeFileSync(report,"{}");
  const d={parts:[],sch:{flags:[],wires:[{net:"SDA",label:true,points:[[10,0],[20,0]]}]}};
  await assert.rejects(finishSchematic({},root,d,null,report),/conflicting-names/);
  const review=JSON.parse(readFileSync(report)).schematicTopology;
  assert.deepEqual(review.issues[0].nets,["GND","SDA"]);
});

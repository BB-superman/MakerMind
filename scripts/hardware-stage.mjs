import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const read=p=>JSON.parse(readFileSync(p));
const state=read("docs/reports/hardware-stage.json");
const digest=data=>createHash("sha256").update(data).digest("hex");
const order="H2 H3 H4 H5 H6 H7 R0 R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11 H8 H9 H10 H11 H12".split(" ");
assert.deepEqual(state.sequence,order);
assert.equal(state.stage,order.find(k=>!state.accepted[k]));
for(const stage of Object.keys(state.accepted)){
 assert(order.indexOf(stage)>=0&&order.indexOf(stage)<order.indexOf(state.stage));
 for(const key of state.requirements[stage]){
  const {file,sha256}=state.accepted[stage][key];
  assert.equal(digest(readFileSync(file)),sha256,key);
 }
}
const pins=read("docs/reports/h1-trees.json").map(x=>[x.repo,x.commit]).sort();
assert.equal(new Set(pins.map(x=>x[0])).size,457);
assert.equal(digest(JSON.stringify(pins)),state.frozenSourceDigest);
if(process.argv.includes("--snapshots")){
 const original=execFileSync("git",["show",state.baseline+":"+state.preview.report]);
 const {snapshots}=read(state.preview.report);
 assert.deepEqual(snapshots,JSON.parse(original).snapshots);
 for(const s of snapshots)assert.equal(digest(readFileSync("local-data/"+s.id+"/C3Climate.eprj3/pcb/PCB1.epcb2")),s.hash,s.id);
 console.log("历史副本摘要核对",snapshots.length);
}
const allowed=["research"];
if(order.indexOf(state.stage)>=order.indexOf("H4")&&!["R0","R1"].includes(state.stage))allowed.push("production");
if(order.indexOf(state.stage)>=order.indexOf("R11"))allowed.push("native");
console.log(state.stage,state.state,allowed);
for(const arg of process.argv.slice(2))if(arg!=="--snapshots"&&!allowed.includes(arg)){
 console.error("当前阶段未开放",arg);process.exitCode=1;
}

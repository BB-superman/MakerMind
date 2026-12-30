import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {checkpoint,routingFailure} from "./c3-flow.mjs";
function setup(t){
  const work=mkdtempSync(join(tmpdir(),"mm-c3-restore-"));
  t.after(()=>rmSync(work,{recursive:true,force:true}));
  return work;
}
test("shell checkpoint includes optional STEP and STL and detects edits and removal",t=>{
  const work=setup(t);
  for(const dir of ["C3Climate.eprj3","enclosure"])mkdirSync(join(work,dir));
  for(const name of ["cad-job.json","shell-status.json","enclosure/result.json",
    ...["lower-shell.step","lid.step","enclosure.step","lid.stl","lower-shell.stl"].map(n=>"enclosure/"+n)])
    writeFileSync(join(work,name),name);
  const hash=()=>checkpoint(work,"shell").hash;
  const legacy=hash();
  for(const ext of ["step","stl"]){
    const file=join(work,"enclosure","keycaps."+ext);
    writeFileSync(file,"first");
    const first=hash();
    assert.notEqual(first,legacy);
    writeFileSync(file,"second");
    assert.notEqual(first,hash());
    rmSync(file);
    assert.equal(hash(),legacy);
  }
});
test("only failed independent routing exposes open nets for task and audit",t=>{
  const work=setup(t),file=join(work,"router.json");
  assert.equal(routingFailure(work),undefined);
  const save=result=>writeFileSync(file,JSON.stringify({engine:"makermind-shapely",value:{result}}));
  save({success:false,totalNetsCount:3,failedNets:["SDA","SCL"]});
  const err=routingFailure(work);
  assert.match(err.message,/3 个网络中有 2 个未布通（SDA、SCL）/);
  assert.equal(err.evidence,file);
  assert.deepEqual(err.failedNets,["SDA","SCL"]);
  save({success:true});
  assert.equal(routingFailure(work),undefined);
});
test("routing evidence survives audit serialization without exposing the work directory",async t=>{
  const {AuditLog}=await import("./audit.mjs");
  const work=setup(t);
  writeFileSync(join(work,"router.json"),JSON.stringify({engine:"makermind-shapely",
    value:{result:{success:false,totalNetsCount:18,failedNets:["GND","DP"]}}}));
  const audit=new AuditLog({directory:work});
  await audit.append({type:"climate.failed",...routingFailure(work).auditEvent});
  const reopened=new AuditLog({directory:work});
  await reopened.init();
  const [event]=reopened.events;
  assert.match(event.message,/GND、DP/);
  assert.equal(event.details.errorCode,"ROUTE_OPEN");
  assert.match(event.details.checkpointId,/^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(event).includes("mm-c3-restore-"),false);
});

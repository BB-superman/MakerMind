import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {recordAudit,auditBoard,repairImage} from "./c3-audit.mjs";
import {AuditLog} from "./audit.mjs";

function fixture(){
  const root=mkdtempSync(join(tmpdir(),"mm-audit-"));
  const v={id:"board-1",version:1,planId:"plan-1",option:{unitKey:false,address:68,displayAddress:60},
    snapshot:{poses:{}},locks:[],conflicts:[],candidatePath:join(root,"x.eprj3")};
  const result={firmware:{artifact:{sha256:"missing"}}};
  return {root,v,result};
}

test("missing evidence never enables release and changed evidence is flagged",()=>{
  const {root,v,result}=fixture();
  const file=join(root,"design.json");
  writeFileSync(file,'{"parts":[]}');
  v.audit=recordAudit(v,result);
  writeFileSync(file,"broken");
  const report=auditBoard(v,result);
  assert.equal(report.productionEligible,false);
  assert.match(report.checks.find(c=>c.id==="requirements").message,/变更/);
  assert.equal(report.checks.find(c=>c.id==="schematic").state,"unverified");
  assert.equal(report.checks.find(c=>c.id==="firmware").state,"failed");
});
test("repair never overwrites an existing image",()=>{
  const {root,v,result}=fixture();
  mkdirSync(join(root,"firmware"));
  const file=join(root,"firmware","firmware.bin");
  writeFileSync(file,"original");
  assert.equal(repairImage(v,result).applied,false);
  assert.equal(readFileSync(file,"utf8"),"original");
});
test("component collision fails assembly even with no unknown heights",()=>{
  const {root,v,result}=fixture();
  writeFileSync(join(root,"shell-status.json"),JSON.stringify({missingHeights:[],
    componentEnvelopes:{passed:false,items:[{ref:"U2",passed:false}]}}));
  const {checks}=auditBoard(v,result);
  assert.equal(checks.find(c=>c.id==="assembly").state,"failed");
  assert.match(checks.find(c=>c.id==="componentEnvelopes").message,/干涉 U2/);
});
test("a pin extending into the base blocks assembly and leaves a cap warning",()=>{
  const {root,v,result}=fixture();
  writeFileSync(join(root,"shell-status.json"),JSON.stringify({missingHeights:[],
    pinTails:{passed:false,items:[{ref:"J1",pin:"1",passed:false}]},
    keyAccess:[{capVerified:false,recessMm:[9.95,10.05]}]}));
  const {checks}=auditBoard(v,result);
  const assembly=checks.find(c=>c.id==="assembly");
  assert.equal(assembly.state,"failed");
  assert.match(assembly.message,/键帽/);
  assert.match(checks.find(c=>c.id==="pinTails").message,/干涉 J1.1/);
});
test("version, audit digest and counts survive AuditLog persistence",async()=>{
  const {root,v,result}=fixture();
  const audit=recordAudit(v,result);
  const details={projectId:v.planId,versionId:v.id,checkpointId:audit.hash,total:audit.checks.length,completed:audit.counts.passed};
  const log=new AuditLog({directory:root});
  await log.append({type:"climate.review",transactionId:v.id,details});
  const [event]=await new AuditLog({directory:root}).list({transactionId:v.id});
  assert.deepEqual(event.details,details);
});

test("interface samples cannot qualify a board and stale input hashes fail",()=>{
  const {root,v,result}=fixture();
  const pcb="C3Climate.eprj3/pcb/PCB1.epcb2";
  mkdirSync(join(root,"C3Climate.eprj3","pcb"),{recursive:true});
  writeFileSync(join(root,pcb),"pcb");
  writeFileSync(join(root,"design.json"),'{"parts":[]}');
  const empty={components:{}};
  writeFileSync(join(root,"native-placement.json"),JSON.stringify({sch:empty,pcb:empty,check:{}}));
  const inputs=auditBoard(v,result).evidence;
  const cases=["EN:0","SDA:50","SDA:100","SDA:200","SCL:50","SCL:100","SCL:200"].map(key=>{
    const [net,pf]=key.split(":");
    return {net,assumedBusPf:Number(pf),status:"passed",netlistSha256:"test",measured:{vout:2,rise3070:4e-7}};
  });
  writeFileSync(join(root,"interface-spice.json"),JSON.stringify({inputs,cases,status:"partial"}));
  const check=()=>auditBoard(v,result).checks.find(c=>c.id==="simulation");
  assert.equal(check().state,"unverified");
  assert.match(check().message,/7 组/);
  writeFileSync(join(root,pcb),"new");
  assert.equal(check().state,"failed");
});

test("missing native bindings cannot be inferred from a saved selection",()=>{
  const {v,result}=fixture();
  v.option.passives=[{ref:"R5",code:"C25804",mpn:"0603WAF1002T5E",packageName:"R0603"}];
  const check=auditBoard(v,result).checks.find(c=>c.id==="passiveBindings");
  assert.equal(check.state,"failed");
  assert.match(check.message,/R5/);
});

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
test("version, audit digest and counts survive AuditLog persistence",async()=>{
  const {root,v,result}=fixture();
  const audit=recordAudit(v,result);
  const details={projectId:v.planId,versionId:v.id,checkpointId:audit.hash,total:audit.checks.length,completed:audit.counts.passed};
  const log=new AuditLog({directory:root});
  await log.append({type:"climate.review",transactionId:v.id,details});
  const [event]=await new AuditLog({directory:root}).list({transactionId:v.id});
  assert.deepEqual(event.details,details);
});

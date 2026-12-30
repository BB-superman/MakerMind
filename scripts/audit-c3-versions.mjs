import {readFileSync,mkdirSync,copyFileSync,mkdtempSync} from "node:fs";
import {join,resolve,basename} from "node:path";
import {strict as assert} from "node:assert";
import {boardRevision} from "../runtime/mm/c3-revisions.mjs";
import {auditBoard,repairImage} from "../runtime/mm/c3-audit.mjs";
const history={versions:[]},reports=[];
for(const [index,root] of process.argv.slice(2).entries()){
  const dir=resolve(root);
  const r=JSON.parse(readFileSync(join(dir,"climate.json")));
  const v=boardRevision(history,{id:basename(dir),base:history.current,locks:index?["J1","J2"]:[],
    option:{unitKey:!!index,side:"right",address:68,displayAddress:60}},r);
  history.versions.push(v);
  history.current=v.id;
  const report=auditBoard(v,r);
  reports.push(report);
  if(index)continue;
  const tmp=mkdtempSync(resolve("local-data/c3-repair-"));
  const target={...v,audit:{baseline:report.evidence},candidatePath:join(tmp,"C3Climate.eprj3")};
  for(const file of [...Object.keys(report.evidence),"firmware/.pio/build/thermometer/firmware.bin"]){
    if(file==="verification.json"||file==="firmware/firmware.bin")continue;
    mkdirSync(join(tmp,file,".."),{recursive:true});
    copyFileSync(join(dir,file),join(tmp,file));
  }
  const state=(id)=>auditBoard(target,r).checks.find(c=>c.id===id).state;
  assert.equal(state("firmware"),"failed");
  let attempts=0;
  const fail=()=>{attempts++;throw Error("test write error")};
  const broken={...target,id:"failure-control"};
  const failureDir=mkdtempSync(resolve("local-data/c3-repair-failure-"));
  for(const file of ["firmware/status.json","firmware/include/climate_mapping.h","native-placement.json","firmware/.pio/build/thermometer/firmware.bin"]){
    mkdirSync(join(failureDir,file,".."),{recursive:true});
    copyFileSync(join(dir,file),join(failureDir,file));
  }
  broken.candidatePath=join(failureDir,"C3Climate.eprj3");
  repairImage(broken,r,fail);
  repairImage(broken,r,fail);
  assert.equal(attempts,3);
  const repair=repairImage(target,r);
  assert.ok(repair.applied);
  assert.equal(state("firmware"),"passed");
  assert.equal(state("spacing"),"failed");
  assert.equal(repairImage(target,r).applied,false);
  report.recoveryExperiment={copy:basename(tmp),failureControl:basename(failureDir),attempts,repair};
}
console.log(JSON.stringify(reports,null,2));

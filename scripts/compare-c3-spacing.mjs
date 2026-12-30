import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {assessPour,spacingGroups} from "../runtime/mm/c3-pour.mjs";
import {improvesSpacing,verifyMovedVias} from "../runtime/mm/c3-bend-repair.mjs";
const paths=process.argv.slice(2);
const viaMode=paths[0]==="--via";
if(viaMode)paths.shift();
assert.ok(paths.length&&paths.length%3===0);
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+".json"),"utf8"));
const hash=dir=>createHash("sha256").update(readFileSync(join(dir,"C3Climate.eprj3","pcb","PCB1.epcb2"))).digest("hex");
const results=[];
while(paths.length){
  const [base,trial,pour]=paths.splice(0,3);
  const r=read(trial,"bend-review");
  const poured=assessPour(pour,read(pour,"pour-review"));
  assert.equal(r.original,hash(base));
  assert.equal(r.candidate,hash(trial));
  assert.equal(r.candidate,poured.original);
  assert.equal(r.before.fingerprint,poured.fingerprint);
  for(const [dir,stats] of [[base,r.before],[trial,r.after]]){
    const route=read(dir,"route-review");
    stats.d001=route.findings.D001??0;
    stats.groups=spacingGroups(read(dir,"drc-review").findings);
    assert.equal(route.scope.fingerprint,stats.fingerprint);
  }
  r.unconnected=read(trial,"netcheck-review").summary.unconnected;
  if(viaMode){
    const copper=dir=>readFileSync(join(dir,"C3Climate.eprj3","pcb","PCB1.epcb2"),"utf8");
    r.verifiedVias=verifyMovedVias(copper(base),copper(trial),r.edits);
    assert.equal(r.verifiedVias.length,r.edits.length);
    assert.deepEqual(verifyMovedVias(copper(base),copper(pour),r.edits),r.verifiedVias);
  }
  const selected=improvesSpacing(r);
  console.log(selected,r.before.groups,r.after.groups,poured.spacing,poured.fillsVerified);
  results.push({selectedForPourReplay:selected,repair:r,poured});
}
writeFileSync(viaMode?"docs/reports/82-vias.json":"docs/reports/81-spacing.json",JSON.stringify(results,null,2)+"\n");

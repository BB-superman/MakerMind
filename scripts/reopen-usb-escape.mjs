import {antennaRegions} from "../runtime/mm/c3-regions.mjs";
import {checkPlacement} from "../runtime/mm/check-c3-placement.mjs";
import {reviewRouting} from "../runtime/mm/review-c3-routing.mjs";
import {copyFileSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const [src,work,base]=process.argv.slice(2,5).map(s=>resolve(s)),bin=process.argv[5];
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+".json"),"utf8"));
const hash=dir=>createHash("sha256").update(readFileSync(join(dir,"C3Climate.eprj3/pcb/PCB1.epcb2"))).digest("hex");
const report=read(work,"escape");
assert.equal(hash(src),report.before.sha256);
assert.equal(hash(work),report.after.sha256);
for(const name of ["geometry","design","router","route-input"])copyFileSync(join(src,name+".json"),join(work,name+".json"));
antennaRegions(work,bin,report.rules.antenna);
const placement=checkPlacement(work,bin);
const r=reviewRouting(work,base,work);
const native={state:r.nativeDrc,violations:placement.violations,placementMatches:placement.placementMatches,
  pins:r.nativePins,netMatch:r.netMatch,regionsVerified:r.regionsVerified,antennaHits:r.antennaConflicts.length,
  failures:r.failures,scopeMatches:r.scope.fingerprint===read(src,"route-review").scope.fingerprint,
  originalUnchanged:hash(src)===report.before.sha256,candidateUnchanged:hash(work)===report.after.sha256};
writeFileSync(join(work,"escape-native.json"),JSON.stringify({...report,nativeCandidateChecked:true,native},null,2));
console.log(native);
assert.ok(native.state==="passed"&&native.placementMatches&&native.scopeMatches&&native.netMatch&&
  native.originalUnchanged&&native.candidateUnchanged&&native.regionsVerified&&!native.antennaHits);

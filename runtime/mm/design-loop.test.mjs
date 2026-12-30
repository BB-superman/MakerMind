import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {resolveStrategies,repairCandidate} from "./design-loop.mjs";
const dir=mkdtempSync(join(tmpdir(),"mm-loop-"));
test("ground policy respects special domains",()=>{
 const low={layers:2,lowSpeed:true};
 assert.equal(resolveStrategies(low).plane,"GND");
 for(const k of ["isolated","rf","analogGround","highCurrent"])assert.equal(resolveStrategies({...low,[k]:true}).plane,null);
});
const inspect=x=>({checks:x,stage:"prePour",fingerprint:"board"});
const candidate={signalsConnected:false,noShorts:true,locks:true,geometry:true,process:true};
test("rollback, exception and third action preserve initial checkpoint",async()=>{
 const result=await repairCandidate({dir,candidate,inspect,actions:{
  changeOrder:x=>({...x,noShorts:false,signalsConnected:true}),
  reroute:()=>{throw Error("blocked")},
  replaceLayout:x=>({...x,signalsConnected:true})
 }});
 assert.deepEqual(result.history.map(x=>x.accepted),[false,false,true]);
 assert.equal(result.previewOnly,true);
 assert.equal(candidate.signalsConnected,false);
 assert.deepEqual(JSON.parse(readFileSync(result.history[2].checkpoint)),candidate);
});
test("no repeat and no scope drift",async()=>{
 const result=await repairCandidate({dir,candidate,inspect:x=>({...inspect(x),fingerprint:x.signalsConnected?"changed":"board"}),
  actions:{changeOrder:x=>({...x,signalsConnected:true}),reroute:x=>x}});
 assert.equal(result.history.length,2);
 assert.deepEqual(result.candidate,candidate);
});

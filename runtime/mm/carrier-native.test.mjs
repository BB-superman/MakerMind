import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {nativeOutcome} from "./carrier-native.mjs";

test("distinguish absent client, incomplete evidence, native failure and verified output",t=>{
  const root=mkdtempSync(join(tmpdir(),"mm-native-test-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const save=(name,data)=>writeFileSync(join(root,name),JSON.stringify(data));
  assert.equal(nativeOutcome(root,new Error("missing")).status,"unavailable");
  save("before-sync.json",{nativeState:"failed"});
  assert.equal(nativeOutcome(root,new Error("timeout")).status,"failed");
  save("pour-review.json",{verified:false,after:{violations:[{errorType:"Netlist Error"}]}});
  assert.match(nativeOutcome(root).summary,/Netlist Error/);
  save("pour-review.json",{verified:true});
  assert.equal(nativeOutcome(root).status,"failed");
  mkdirSync(join(root,"candidate.eprj3","pcb"),{recursive:true});
  save("candidate.eprj3/pcb/PCB1.epcb2",{});
  assert.equal(nativeOutcome(root,new Error("interrupted")).status,"failed");
  assert.equal(nativeOutcome(root).status,"verified");
});

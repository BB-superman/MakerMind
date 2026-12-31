import test from "node:test";
import assert from "node:assert/strict";
import {generateCandidates} from "./placement-v2.mjs";

test("cancel before placement does not modify the design",()=>{
  const design={board:{width:2200,height:1800}};
  assert.throws(()=>generateCandidates(design,null,{signal:AbortSignal.abort()}),{name:"AbortError"});
  assert.equal(design.board.width,2200);
});

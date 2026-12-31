import test from "node:test";
import assert from "node:assert/strict";
import {TaskManager} from "./tasks.mjs";
import {climateActions} from "./c3-flow.mjs";

test("retired builds can be inspected but never dispatched",async()=>{
  const state={kind:"none",mode:"auto",text:"桌面温湿度计，SHT30，OLED",
    definition:{key:"saved",planId:"plan"}};
  const actions=climateActions({key:()=>"saved",conversations:{state:()=>state}});
  assert.equal(actions.preview(state),undefined);
  await assert.rejects(actions.handle("c3-build",{planId:"plan"}));
  assert.equal(state.climateRuns,undefined);
  state.climateRuns=[{id:"previous",planId:"plan",finished:false,checkpoints:{route:{result:{candidatePath:"old"}}}}];
  assert.equal(actions.preview(state).run.candidatePath,"old");
  const tasks=new TaskManager({root:"."});
  const task={kind:"climate-build",scope:"s",planId:"plan",state:"interrupted",progress:{percent:0},resumable:true};
  assert.equal(await tasks.canResumeTask(task),false);
  const row=tasks.publicTask(task);
  assert.equal(row.canResume||row.canRetry||row.canReapply,false);
});

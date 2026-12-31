import {test} from "node:test";
import assert from "node:assert/strict";
import {boardLocks,boardRevision,decideBoard,currentBoard} from "./c3-revisions.mjs";

const request="锁定屏幕和 USB，在右侧增加一个温度单位切换键";
function setup(){
  const history={versions:[]},s={mode:"auto",climateHistory:history};
  const snap={parts:{J1:{},J2:{}},poses:{J1:[2,3,0],J2:[4,5,0]},geometry:{J1:[],J2:[]},
    copper:{},openings:{},interfaces:{ports:[{},{},{address:60}]}};
  const option={side:"right",unitKey:false,address:68,displayAddress:60};
  const base=boardRevision(history,{id:"a",option,locks:[]},{failures:["clearance"]},snap);
  history.versions.push(base);
  history.current=base.id;
  const next=structuredClone(snap);
  next.parts.SW3={};
  next.openings.SW3={};
  next.poses.SW3=[9,8,0];
  next.interfaces.key={gpio:3};
  const record={id:"b",base:"a",locks:boardLocks(request,base),option:{...option,unitKey:true}};
  return {s,record,next,history};
}
test("add unit switch with both interfaces locked, accept and restore",()=>{
  const {s,record,next,history}=setup();
  assert.deepEqual(record.locks,["J1","J2"]);
  assert.equal(currentBoard(s).option.unitKey,false);
  assert.equal(record.option.unitKey,true);
  assert.equal(record.option.side,"right");
  const candidate=boardRevision(history,record,{failures:["clearance"]},next);
  history.versions.push(candidate);
  assert.deepEqual(candidate.diff,["原理图 +SW3","PCB 位置 +SW3","上盖开孔 +SW3","固件接口"]);
  assert.equal(currentBoard(s).id,"a");
  decideBoard(s,"b","accept");
  assert.equal(currentBoard(s).productionEligible,false);
  assert.deepEqual(boardLocks("调整侧面",currentBoard(s)),["J1","J2"]);
  decideBoard(s,"a","restore");
  assert.equal(currentBoard(s).id,"a");
  assert.equal(history.versions.length,2);
});
test("locked address and position block acceptance and discarded copies stay archived",()=>{
  const {s,record,next,history}=setup();
  next.poses.J2[2]=90;
  next.interfaces.ports[2].address=61;
  const candidate=boardRevision(history,record,{},next);
  history.versions.push(candidate);
  assert.equal(candidate.conflicts.length,2);
  assert.throws(()=>decideBoard(s,"b","accept"),/锁定/);
  s.mode="discussion";
  assert.throws(()=>decideBoard(s,"b","discard"));
  s.mode="auto";
  decideBoard(s,"b","discard");
  assert.equal(candidate.status,"discarded");
  assert.throws(()=>decideBoard(s,"b","restore"));
  assert.equal(currentBoard(s).id,"a");
});

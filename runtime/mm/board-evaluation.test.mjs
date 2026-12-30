import test from "node:test";
import assert from "node:assert/strict";
import {evaluateBoard,scoringReference,geometryDigest} from "./board-evaluation.mjs";

function fixture(stage="prePour"){
 const board={revision:"synthetic-1",width:12,height:8,
  parts:[2,10].map((x,i)=>({ref:"R"+i,x,y:4,layer:1,width:1,height:1,footprint:"test"})),
  pads:[2,10].map((x,i)=>({ref:"R"+i,pin:1,net:"S",x,y:4,width:.6,height:.6,layer:1})),
  tracks:stage==="placement"?[]:[{net:"S",x1:2,y1:4,x2:10,y2:4,width:.2,layer:1}],
  vias:[],pours:[]};
 const rules={layers:2,planes:{},minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.25,
  minDrill:.2,minAnnular:.1,maxDiagonalMm:3,expectedRefs:["R0","R1"],
  locks:[{ref:"R0",layer:1,x:2,y:4,angle:0}],highSpeed:[],differentialPairs:[],
  thermalPairs:[],access:[],alignmentGroups:[],supplies:[]};
 return {board,reference:scoringReference(board,rules),stage};
}
test("stage-specific measurements with no manufacturing assertion",()=>{
 for(const stage of ["placement","prePour","postPour"]){
  const r=evaluateBoard(fixture(stage));
  assert(r.passed,JSON.stringify([stage,r.issues,r.missing]));
  assert.equal(r.productionEligible,false);
 }
});
test("frozen geometry, identity, design rules and revision",()=>{
 for(const mutate of [
  b=>b.parts.pop(),b=>b.pads.pop(),b=>b.pads[0].net="X",b=>b.parts[0].footprint="changed",
  b=>b.width++,b=>b.tracks[0].width=.199,b=>b.parts[0].x++,
  b=>b.rules={minWidth:.01},b=>b.revision="other",b=>b.tracks=[]]){
  const f=fixture(); mutate(f.board);
  assert.equal(evaluateBoard(f).passed,false,String(mutate));
 }
});
test("final requires separate same-revision complete evidence for each check",()=>{
 const f=fixture("final");
 assert.equal(evaluateBoard(f).passed,false);
 const digest=geometryDigest(f.board);
 const base={revision:f.board.revision,digest,fingerprint:f.reference.fingerprint,source:"unit fixture"};
 f.evidence={reopened:{...base,saved:true,closed:true,reloaded:true,readbackDigest:digest}};
 for(const key of ["netMatch","drc","independent"])f.evidence[key]={...base,complete:true,errors:[]};
 assert(evaluateBoard(f).passed);
 for(const key of Object.keys(f.evidence)){
  const stale=structuredClone(f); stale.evidence[key].digest="old";
  assert(!evaluateBoard(stale).passed);
 }
 f.evidence.drc.errors=["clearance"];assert(!evaluateBoard(f).passed);
});
test("plane obligation moves from pending before fill to full connectivity after fill",()=>{
 const f=fixture();
 const {board}=f;
 board.pads.push(...board.pads.map(p=>({...p,pin:2,y:5,net:"GND"})));
 const rules={...f.reference.rules,planes:{GND:{anchor:"R0.2",layers:[1,2],minNeck:.25}}};
 f.reference=scoringReference(board,rules);
 const pre=evaluateBoard(f);assert(pre.passed,JSON.stringify(pre.issues));
 f.stage="postPour";
 assert(!evaluateBoard(f).passed);
 board.pours=[1,2].map(layer=>({net:"GND",filled:true,layer,outer:[[1,4.6],[11,4.6],[11,7],[1,7]]}));
 assert(evaluateBoard(f).issues.some(i=>i.code==="island"));
 board.vias=[{x:6,y:6,drill:.2,diameter:.6,net:"GND"}];
 const ok=evaluateBoard(f);assert(ok.passed,JSON.stringify(ok.issues));
 board.pads[1].x-=.1;
 assert(evaluateBoard(f).issues.some(i=>i.code==="inventory"));
});
test("candidate cannot substitute a plane trace or a changed baseline",()=>{
 const f=fixture();
 const {board}=f;
 const rules={...f.reference.rules,planes:{S:{anchor:"R0.1",layers:[1,2],minNeck:.25}},forbidPlaneTracks:true};
 f.reference=scoringReference(board,rules);
 const result=evaluateBoard(f);
 assert(!result.passed);
 assert(result.issues.some(i=>i.code==="planeTrack"&&i.net==="S"&&i.strategy));
 f.reference.rules.minWidth=.01;
 assert(evaluateBoard(f).issues.some(i=>i.code==="revision"));
});

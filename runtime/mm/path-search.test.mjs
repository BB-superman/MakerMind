import test from "node:test";
import assert from "node:assert/strict";
import {findPath} from "./path-search.mjs";
import {measureRouting} from "../../resources/easyeda/skills/makermind-hardware/scripts/measure-routing.mjs";

const rules={minWidth:.2,minClearance:.2,minEdgeMm:.2,maxDiagonalMm:2,layers:2,
  gridMm:.5,highSpeed:[],differentialPairs:[]};
const pad=(ref,x,y,layer=1)=>({ref,pin:1,net:"A",x,y,width:.6,height:.6,angle:0,layer});
function fixture(){
  const start=pad("J1",1,4),end=pad("J2",11,4);
  return {board:{width:12,height:8,pads:[start,end],tracks:[],vias:[]},args:{start,end,net:"A"}};
}
function routed({board,args},r=rules){
  const original=structuredClone(board);
  const result=findPath(board,r,args);
  assert.equal(result.reason,undefined);
  assert.deepEqual(board,original);
  assert.ok(result.tracks.length);
  const audit=measureRouting({...board,tracks:[...board.tracks,...result.tracks],
    vias:[...board.vias,...result.vias]},r);
  assert.deepEqual(audit.issues.filter(i=>i.net==="A"||i.severity==="hard"),[]);
  return result;
}
test("straight runs merge; net-specific width and terminal centers survive",()=>{
  const f=fixture();
  const a=routed(f,{...rules,minWidthByNet:{A:.4}});
  assert.deepEqual(a.tracks,[{net:"A",layer:1,width:.4,x1:1,y1:4,x2:11,y2:4}]);
  f.args.width=.2;
  assert.equal(findPath(f.board,{...rules,minWidthByNet:{A:.4}},f.args).reason,"INVALID_WIDTH");
});
test("exact off-grid endpoint; no arbitrary angle terminal stub",()=>{
  const f=fixture();
  Object.assign(f.args.end,{x:10.12,y:4.55});
  const {tracks}=routed(f);
  assert.equal(tracks.at(-1).x2,10.12);
  assert.equal(tracks.at(-1).y2,4.55);
});
test("continuous diagonals stay short and bends remain 135 degrees",()=>{
  const f=fixture();
  f.args.end.y=7;
  assert.ok(routed(f).tracks.length>=4);
});
test("a foreign rotated pad intercepts the line only after rotation",()=>{
  const f=fixture();
  const p={...pad("U",6,2.5),net:"B",width:4,height:.4};
  f.board.pads.push(p);
  assert.equal(routed(f).tracks.length,1);
  p.angle=45;
  assert.ok(routed(f).tracks.length>1);
});
test("avoid unrelated bodies, keepouts, tracks and through vias",()=>{
  for(const kind of ["parts","keepouts","tracks","vias"]){
    const f=fixture();
    const shape={ref:"U",x:6,y:4,width:1,height:1,angle:30,layer:1};
    f.board[kind]=[kind==="tracks"?{net:"B",layer:1,x1:6,y1:3,x2:6,y2:5,width:.3}:
      kind==="vias"?{net:"B",x:6,y:4,diameter:.6,drill:.3}:shape];
    assert.ok(routed(f).tracks.length>1);
  }
});
test("a full-height top keepout requires two legal layer transitions",()=>{
  const f=fixture();
  const r={...rules,keepouts:[{x:6,y:4,width:1,height:8,layer:1}]};
  const result=routed(f,r);
  assert.equal(result.vias.length,2);
  assert.deepEqual(result.tracks.map(t=>t.layer),[1,2,1]);
  assert.equal(findPath(f.board,{...r,maxVias:0},f.args).reason,"NO_PATH");
});
test("through via respects intermediate layer keepout and allowed signal layers",()=>{
  const f=fixture();
  f.args.end.layer=4;
  const r={...rules,layers:4,keepouts:[{x:6,y:4,width:6,height:8,layer:2}],
    highSpeed:[{net:"A",allowedLayers:[1,4],maxVias:1}]};
  const result=routed(f,r);
  assert.equal(result.vias.length,1);
  assert.ok(Math.abs(result.vias[0].x-6)>=3.5);
});
test("dense escape prevents turning inside the pad shadow",()=>{
  const f=fixture();
  f.args.start.width=2;
  f.args.end.y=5;
  const result=routed(f,{...rules,densePitchMm:1,minEscapeMm:.6});
  const t=result.tracks[0];
  assert.ok(Math.hypot(t.x2-t.x1,t.y2-t.y1)>=(t.y1===t.y2?1.6:Math.SQRT2*.3+.6));
});
test("history diverts the path without changing geometry",()=>{
  const f=fixture();
  f.args.history=(x,y,layer,net)=>layer===1&&net==="A"&&x>=5&&x<=7&&y===4?20:0;
  assert.ok(routed(f).tracks.length>1);
});
test("budget exhaustion never returns a partial path; cancellation propagates",()=>{
  const {board,args}=fixture();
  assert.deepEqual(findPath(board,{...rules,maxExpanded:2},args),
    {tracks:[],vias:[],reason:"SEARCH_LIMIT",expanded:2});
  const ctl=new AbortController();
  args.signal=ctl.signal;
  args.history=()=>{ctl.abort();return 0};
  assert.throws(()=>findPath(board,rules,args),{name:"AbortError"});
});

test("existing same-net copper cannot be duplicated by a new branch",()=>{
  const f=fixture();
  f.board.tracks.push({net:"A",layer:1,x1:1,y1:4,x2:4,y2:4,width:.2});
  const result=routed(f);
  assert.notEqual(result.tracks[0].y2,4);
});
test("edge violation and a sealed destination yield no copper",()=>{
  for(const kind of ["edge","blocked"]){
    const f=fixture();
    if(kind==="edge")f.args.end.x=11.8;
    else f.board.pads.push({...pad("X",11,4),net:"B"});
    assert.deepEqual(findPath(f.board,rules,f.args),
      {tracks:[],vias:[],expanded:0,reason:"NO_PATH"});
  }
});

test("SMD end landing preserves real overlap and full clearance without moving the pin",()=>{
  const f=fixture();
  Object.assign(f.args.start,{shape:"rect",width:1.2,height:.25});
  for(const sign of [-1,1]) f.board.pads.push({...pad("U",1,4+sign*.418),net:"B",width:1.2,height:.25});
  const {tracks}=routed(f);
  assert.ok(tracks[0].x1>1.6&&tracks[0].x1<1.7);
  f.board.pads.slice(2).forEach(p=>p.y=4+Math.sign(p.y-4)*.39);
  assert.equal(findPath(f.board,rules,f.args).reason,"NO_PATH");
});

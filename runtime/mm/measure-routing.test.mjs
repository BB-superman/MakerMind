import test from "node:test";
import assert from "node:assert/strict";
import {measureRouting} from "../../resources/easyeda/skills/makermind-hardware/scripts/measure-routing.mjs";

const track=(net,x1,y1,x2,y2,layer=1,width=.2)=>({net,layer,width,x1,y1,x2,y2});
const pad=(net,x,y,layer=1)=>({ref:net+x,pin:1,net,x,y,layer});
const via=(net,x,y)=>({net,x,y,diameter:.3,drill:.15});
function fixture(){
  return [{
    width:12,height:8,parts:[],vias:[],
    pads:[pad("P",1,1),pad("P",9,1),pad("N",1,1.5),pad("N",9,1.5)],
    tracks:[track("P",1,1,9,1),track("N",9,1.5,1,1.5)]
  },{
    layers:2,minWidth:.2,minClearance:.3,maxDiagonalMm:3,
    channels:[{id:"USB",width:.7,nets:["P","N"],layer:1}],
    highSpeed:[{net:"P",maxLengthMm:8,maxVias:0,allowedLayers:[1]}],
    differentialPairs:[{p:"P",n:"N",maxSkewMm:0,minGapMm:.3,maxGapMm:.3,minCoverage:1}]
  }];
}
const codes=r=>r.issues.map(x=>x.code);
test("exact clearance, projected gap, channel width and reversed pair",()=>{
  const args=fixture(),original=structuredClone(args),r=measureRouting(...args);
  assert.deepEqual(args,original);
  assert.deepEqual(r.metrics,{routing:100,signal:100});
  assert.equal(r.measurements.differentialPairs[0].coverage,1);
  assert.equal(r.measurements.lengthMm,16);
  assert.deepEqual(r.issues,[]);
});
test("local width, channel and pair limits fail independently",()=>{
  const [b,q]=fixture();
  b.tracks[0].width=.19;
  b.tracks[1].x1=8;b.pads[3].x=8;
  q.channels[0].width=.68;
  q.highSpeed[0].maxLengthMm=7;
  const r=measureRouting(b,q);
  for(const k of ["TRACK_WIDTH","CHANNEL_WIDTH","PAIR_SKEW","SIGNAL_LENGTH","PAIR_COVERAGE"])assert.ok(codes(r).includes(k),k);
  assert.deepEqual(r.metrics,{routing:0,signal:0});
});
test("crossing lines and through vias use copper radii across physical layers",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("Z",5,.7,5,5,2));
  assert.ok(!codes(measureRouting(b,q)).includes("COPPER_SHORT"));
  b.tracks.at(-1).layer=1;
  assert.ok(codes(measureRouting(b,q)).includes("COPPER_SHORT"));
  b.tracks.pop();
  b.vias.push(via("Z",4,1.95));
  assert.ok(codes(measureRouting(b,q)).includes("CLEARANCE"));
});
test("missing scope, unbound pads and missing rules stay unknown",()=>{
  const [b,q]=fixture();
  assert.equal(measureRouting(b,{}).metrics.signal,null);
  delete q.minWidth;
  b.pads.pop();
  const r=measureRouting(b,q);
  assert.deepEqual(r.metrics,{routing:null,signal:null});
  assert.ok(codes(r).includes("MISSING_SIGNAL_PATH"));
  assert.equal(measureRouting({},{}).metrics.routing,null);
});
test("split and reversed diagonal cannot hide the length limit",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("D",1,3,3,5),track("D",4,6,3,5));
  const r=measureRouting(b,q);
  assert.ok(codes(r).includes("LONG_DIAGONAL"));
  q.maxDiagonalMm=Math.sqrt(18);
  assert.ok(!codes(measureRouting(b,q)).includes("LONG_DIAGONAL"));
});
test("same-length traces on different layers have no same-layer coupling",()=>{
  const [b,q]=fixture();
  b.tracks[1].layer=b.pads[2].layer=b.pads[3].layer=2;
  delete q.channels;
  const r=measureRouting(b,q);
  assert.equal(r.measurements.differentialPairs[0].coverage,0);
  assert.ok(codes(r).includes("PAIR_COVERAGE"));
});
test("repeating identical copper cannot double the coupled span",()=>{
  const [b,q]=fixture();
  b.tracks.push({...b.tracks[1]});
  const r=measureRouting(b,q);
  assert.ok(codes(r).includes("DUPLICATE_COPPER"));
  assert.equal(r.metrics.routing,0);
  assert.ok(r.metrics.signal!==100);
});
test("tee on an unsplit trunk cannot pad pair length",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("N",5,1.5,5,4));
  const r=measureRouting(b,q);
  assert.equal(r.metrics.signal,null);
  assert.equal(r.measurements.branches,1);
  assert.equal(r.measurements.bends,0);
});
test("reference net is explicit, only geometric proximity is counted",()=>{
  const [b,q]=fixture();
  b.tracks=[track("P",1,1,5,1),track("P",5,1,9,1,2)];
  b.pads=b.pads.slice(0,2);b.pads[1].layer=2;
  b.vias=[via("P",5,1),via("AGND",5,2)];
  q.channels=[];q.differentialPairs=[];
  q.highSpeed[0]={net:"P",maxReturnViaMm:1,referenceNet:"GND",allowedLayers:[1],maxVias:0};
  let r=measureRouting(b,q);
  for(const k of ["MISSING_RETURN_VIA","SIGNAL_LAYER","SIGNAL_VIAS"])assert.ok(codes(r).includes(k));
  b.vias.push(via("GND",5,3));
  r=measureRouting(b,q);
  assert.deepEqual(r.measurements.highSpeed[0].returnDistances,[2]);
  assert.ok(codes(r).includes("RETURN_DISTANCE"));
});
test("equal overhangs past both receiving pads do not count as a matched pair",()=>{
  const [b,q]=fixture();
  b.tracks[0].x2=10;
  b.tracks[1].x1=10;
  assert.equal(measureRouting(b,q).metrics.signal,null);
  b.pads=[];
  assert.equal(measureRouting(b,q).metrics.routing,null);
});
test("tight internal angle is distinct from a straight split",()=>{
  const [b,q]=fixture();
  b.tracks.splice(0,1,track("P",1,1,4,1),track("P",4,1,9,1));
  assert.equal(measureRouting(b,q).measurements.bends,0);
  b.tracks[1].x2=3;b.tracks[1].y2=.5;
  assert.ok(codes(measureRouting(b,q)).includes("ACUTE"));
});
test("plane copper defers connectivity only, preserving reference distances and clearance",()=>{
  const [b,q]=fixture();
  b.tracks=[track("P",1,1,5,1),track("P",5,1,9,1,2)];
  b.pads=[pad("P",1,1),pad("P",9,1,2),pad("GND",2,4),pad("GND",8,4)];
  b.vias=[via("P",5,1),via("GND",5,2),via("GND",6,3)];
  q.channels=[];q.differentialPairs=[];
  q.highSpeed=[{net:"P",referenceNet:"GND",maxReturnViaMm:1}];
  const unbound=codes(measureRouting(b,q));
  for(const code of ["MISSING_NET_ROUTE","DISJOINT_COPPER","PAD_ANCHOR"])assert.ok(unbound.includes(code));
  q.planes={GND:{anchor:"J2.1",layers:[1,2],minNeck:.3}};
  const r=measureRouting(b,q);
  assert.deepEqual(r.metrics,{routing:100,signal:100});
  assert.deepEqual(r.measurements.highSpeed[0].returnDistances,[1]);
  b.vias[1].y=1.4;
  assert.ok(codes(measureRouting(b,q)).includes("CLEARANCE"));
});
test("impedance requires matching revision, source, stackup and actual ohms",()=>{
  const [b,q]=fixture();
  q.highSpeed=[{net:"P",targetOhm:50,toleranceOhm:5}];
  b.revision="r2";
  const sample={net:"P",revision:"r2",ohm:55,source:"test-fixture",stackup:"example"};
  for(const change of [{revision:"r1"},{source:" "},{stackup:null},{net:"N"},{ohm:null}]){
    b.impedance=[{...sample,...change}];
    const r=measureRouting(b,q);
    assert.equal(r.metrics.signal,null);
    assert.ok(codes(r).includes("MISSING_IMPEDANCE_EVIDENCE"));
  }
  b.impedance=[sample];
  const r=measureRouting(b,q);
  assert.equal(r.metrics.signal,100);
  assert.deepEqual(r.measurements.highSpeed[0].impedance,[{
    revision:"r2",ohm:55,source:"test-fixture",stackup:"example"
  }]);
  b.impedance.push({...sample,ohm:44.99});
  assert.ok(codes(measureRouting(b,q)).includes("IMPEDANCE"));
  delete q.highSpeed[0].toleranceOhm;
  assert.equal(measureRouting(b,q).metrics.signal,null);
});
test("rotated body traversal ignores the component's own net, opposite side and DNP",()=>{
  const [b,q]=fixture();
  const body={ref:"R1",layer:1,x:5,y:1,width:1,height:2,angle:90};
  b.parts=[body,{...body,ref:"back",layer:2},{...body,ref:"empty",mounted:false}];
  b.pads[0].ref=body.ref;
  b.tracks[1].y1=b.tracks[1].y2=1.4;
  const r=measureRouting(b,q);
  assert.equal(r.measurements.bodyCrossings.length,1);
  assert.equal(r.measurements.bodyCrossings[0].net,"N");
  assert.equal(r.measurements.bodyCrossings[0].lengthMm,2);
  assert.ok(codes(r).includes("BODY_CROSSING"));
  b.tracks[1].y1=b.tracks[1].y2=1.5;
  assert.equal(measureRouting(b,q).measurements.bodyCrossings.length,0);
});
test("one-layer via is reviewed, test and plane vias retain their declared purpose",()=>{
  const [b,q]=fixture();
  b.vias=[via("P",2,1),{...via("P",4,1),purpose:"test"},via("GND",7,5)];
  q.planes={GND:{anchor:"J1.1",layers:[1,2],minNeck:.2}};
  const r=measureRouting(b,q);
  assert.deepEqual(r.measurements.viaTransitions.map(v=>v.protected),[false,true,true]);
  assert.equal(r.issues.filter(i=>i.code==="NO_LAYER_CHANGE").length,1);
  b.tracks.push(track("P",2,1,2,3,2));
  assert.ok(!codes(measureRouting(b,q)).includes("NO_LAYER_CHANGE"));
});
test("dense escape measures outside rotated pad shadow, including split exports",()=>{
  const [b,q]=fixture();
  q.densePitchMm=.5;q.minEscapeMm=.3;
  Object.assign(b.pads[0],{ref:"J",width:.3,height:.8,angle:90});
  Object.assign(b.pads[2],{ref:"J",width:.3,height:.8,angle:90});
  b.tracks.splice(0,1,track("P",1,1,1.2,1),track("P",1.7,1,1.2,1),track("P",1.7,1,2,.7));
  let r=measureRouting(b,q);
  assert.ok(Math.abs(r.measurements.escapes[0].straightMm-.3)<1e-7);
  assert.ok(!codes(r).includes("DENSE_ESCAPE"));
  q.minEscapeMm=.31;
  assert.ok(codes(measureRouting(b,q)).includes("DENSE_ESCAPE"));
  b.tracks.splice(1,1);
  assert.ok(codes(measureRouting(b,q)).includes("PAD_SHADOW"));
  delete b.pads[0].width;
  assert.ok(codes(measureRouting(b,q)).includes("MISSING_ESCAPE_PAD"));
});
test("parallel runs join split reversed neighbours without counting intended pair or gaps",()=>{
  const [b,q]=fixture();
  q.maxParallelMm=7.9;q.parallelGapMm=.3;
  assert.equal(measureRouting(b,q).measurements.parallelRuns.length,0);
  q.differentialPairs=[];
  b.tracks=[track("P",1,1,5,1),track("P",9,1,5,1),track("N",4,1.5,1,1.5),track("N",4,1.5,9,1.5)];
  const r=measureRouting(b,q);
  assert.equal(r.measurements.parallelRuns.length,1);
  assert.equal(r.measurements.parallelRuns[0].lengthMm,8);
  assert.ok(codes(r).includes("ADJACENT_PARALLEL"));
  q.maxParallelMm=8;
  assert.ok(!codes(measureRouting(b,q)).includes("ADJACENT_PARALLEL"));
  b.tracks[3].x1=4.1;
  assert.equal(measureRouting(b,q).measurements.parallelRuns.length,2);
  q.parallelGapMm=.29;
  assert.equal(measureRouting(b,q).measurements.parallelRuns.length,0);
});

// Five-case matrix. Each case checks the named rule family, not release status.
function through(b){
  b.tracks=[track("P",1,1,5,1),track("P",5,1,9,1,2),...b.tracks.slice(1)];
  b.vias=[via("P",5,1)];
  b.pads[1].layer=2;
}
function reference(b,q,distance){
  through(b);
  b.tracks.pop(); b.pads.length=2;
  q.differentialPairs=[];q.channels=[];
  q.highSpeed=[{net:"P",referenceNet:"GND",maxReturnViaMm:1}];
  q.planes={GND:{anchor:"J.1",layers:[1,2],minNeck:.3}};
  b.vias.push(via("GND",5,1+distance));
}
function impedance(b,q,ohm){
  b.revision="current";
  b.impedance=[{net:"P",revision:b.revision,ohm,source:"fixture",stackup:"test"}];
  q.highSpeed=[{net:"P",targetOhm:50,toleranceOhm:5}];
}
function body(b,y){
  b.parts=[{ref:"U",x:5,y,width:1,height:2,angle:90,layer:1}];
}
function dense(b,q,x){
  q.densePitchMm=.5;q.minEscapeMm=.3;
  for(const p of [b.pads[0],b.pads[2]])Object.assign(p,{ref:"J",width:.3,height:.8,angle:90});
  b.tracks.splice(0,1,track("P",1,1,x,1),track("P",x,1,2,.5));
}
function parallel(q,max){
  q.differentialPairs=[];q.maxParallelMm=max;q.parallelGapMm=.3;
}
function expectCodes(b,q,expected){
  const result=measureRouting(b,q);
  const absent=expected.startsWith("!");
  for(const id of expected.replace(/^!/,"").split(" "))
    assert.equal(codes(result).includes(id),!absent,JSON.stringify({id,issues:result.issues}));
  if(absent)assert.ok(!result.issues.some(x=>x.severity==="unknown"&&x.source==="routing"),JSON.stringify(result.issues));
}
test("宽线满足退边",()=>{
  const [b,q]=fixture();
  q.minEdgeMm=.7;
  q.minWidth=.18;
  expectCodes(b,q,"!TRACK_WIDTH COPPER_EDGE");
});
test("线宽和退边同时不足",()=>{
  const [b,q]=fixture();
  q.minEdgeMm=.91;
  q.minWidth=.21;
  expectCodes(b,q,"TRACK_WIDTH COPPER_EDGE");
});
test("外缘恰在边界",()=>{
  const [b,q]=fixture();
  q.minEdgeMm=.9;
  expectCodes(b,q,"!TRACK_WIDTH COPPER_EDGE");
});
test("板宽与最小线宽均缺失",()=>{
  const [b,q]=fixture();
  delete b.width;
  delete q.minWidth;
  expectCodes(b,q,"MISSING_BOUNDS MISSING_minWidth");
});
test("缩窄局部短段仍按网络限宽",()=>{
  const [b,q]=fixture();
  q.minWidthByNet={P:.2};
  q.minWidth=.1;
  b.tracks.splice(0,1,track("P",1,1,1.1,1,1,.15),track("P",1.1,1,9,1));
  expectCodes(b,q,"TRACK_WIDTH");
});
test("留有正间距裕量",()=>{
  const [b,q]=fixture();
  q.minClearance=.2;
  expectCodes(b,q,"!CLEARANCE COPPER_SHORT");
});
test("异网交叉短接",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("A",4,.5,4,2));
  expectCodes(b,q,"COPPER_SHORT");
});
test("铜边恰达净距",()=>{
  const [b,q]=fixture();
  q.minClearance=.3;
  expectCodes(b,q,"!CLEARANCE COPPER_SHORT");
});
test("缺净距不推定通过",()=>{
  const [b,q]=fixture();
  delete q.minClearance;
  expectCodes(b,q,"MISSING_minClearance");
});
test("器件背层走线仍须避开通孔",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("A",1,5,9,5,2));
  b.vias.push(via("B",4,5.5));
  expectCodes(b,q,"CLEARANCE");
});
test("正交长线符合角度和长度",()=>{
  const [b,q]=fixture();
  q.minSegmentMm=.4;
  expectCodes(b,q,"!OFF_ANGLE FRAGMENT ZERO_LENGTH");
});
test("短斜线偏角及零长",()=>{
  const [b,q]=fixture();
  q.minSegmentMm=.5;
  b.tracks.push(track("A",2,3,2.2,3.1),track("A",3,3,3,3));
  expectCodes(b,q,"OFF_ANGLE FRAGMENT ZERO_LENGTH");
});
test("碎段等于最小长度",()=>{
  const [b,q]=fixture();
  q.minSegmentMm=.5;
  b.tracks.push(track("A",2,3,2.5,3));
  const t=b.tracks.at(-1);
  b.pads.push(pad("A",t.x1,t.y1),pad("A",t.x2,t.y2));
  expectCodes(b,q,"!FRAGMENT");
});
test("缺端点不参与方向判定",()=>{
  const [b,q]=fixture();
  delete b.tracks[0].x1;
  expectCodes(b,q,"MISSING_TRACK");
});
test("反向复制短段仍视为碎段与重复铜",()=>{
  const [b,q]=fixture();
  q.minSegmentMm=.5;
  b.tracks.push(track("A",2,3,2.3,3),track("A",2.3,3,2,3));
  expectCodes(b,q,"FRAGMENT DUPLICATE_COPPER");
});
test("短倒角保留",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("A",1,3,2,4));
  const t=b.tracks.at(-1);
  b.pads.push(pad("A",t.x1,t.y1),pad("A",t.x2,t.y2));
  expectCodes(b,q,"!LONG_DIAGONAL");
});
test("直接超出斜长",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("A",1,3,4,6));
  expectCodes(b,q,"LONG_DIAGONAL");
});
test("斜长精确等限",()=>{
  const [b,q]=fixture();
  q.maxDiagonalMm=Math.sqrt(8);
  b.tracks.push(track("A",1,3,3,5));
  const t=b.tracks.at(-1);
  b.pads.push(pad("A",t.x1,t.y1),pad("A",t.x2,t.y2));
  expectCodes(b,q,"!LONG_DIAGONAL");
});
test("缺少斜线规则",()=>{
  const [b,q]=fixture();
  delete q.maxDiagonalMm;
  expectCodes(b,q,"MISSING_maxDiagonalMm");
});
test("逆序拆斜段不减长度",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("A",4,6,3,5),track("A",1,3,3,5));
  expectCodes(b,q,"LONG_DIAGONAL");
});
test("直线无额外折点",()=>{
  const [b,q]=fixture();
  q.maxDetourRatio=1.1;
  q.maxBends=1;
  expectCodes(b,q,"!BENDS DETOUR");
});
test("直角绕行超过双限",()=>{
  const [b,q]=fixture();
  q.maxBends=1;
  q.maxDetourRatio=1.1;
  b.tracks.splice(0,1,track("P",1,1,1,.5),track("P",1,.5,9,.5),track("P",9,.5,9,1));
  expectCodes(b,q,"RIGHT_ANGLE DETOUR BENDS");
});
test("折点及绕行比恰好达限",()=>{
  const [b,q]=fixture();
  q.maxBends=2;
  q.maxDetourRatio=9/8;
  b.tracks.splice(0,1,track("P",1,1,1,.5),track("P",1,.5,9,.5),track("P",9,.5,9,1));
  expectCodes(b,q,"!DETOUR BENDS");
});
test("无端点不可核绕行",()=>{
  const [b,q]=fixture();
  b.pads=[];
  q.maxDetourRatio=1;
  expectCodes(b,q,"MISSING_NET_TERMINALS");
});
test("反向短边仍识别锐折",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("P",8,.7,9,1));
  expectCodes(b,q,"ACUTE");
});
test("可容纳两轨与净距",()=>{
  const [b,q]=fixture();
  q.channels[0].width=.8;
  expectCodes(b,q,"!CHANNEL_WIDTH");
});
test("通道狭窄",()=>{
  const [b,q]=fixture();
  q.channels[0].width=.69;
  expectCodes(b,q,"CHANNEL_WIDTH");
});
test("净宽恰好够用",()=>{
  const [b,q]=fixture();
  q.channels[0].width=.7;
  expectCodes(b,q,"!CHANNEL_WIDTH");
});
test("通道漏网几何",()=>{
  const [b,q]=fixture();
  q.channels[0].nets.push("X");
  expectCodes(b,q,"MISSING_CHANNEL_TRACKS");
});
test("重复网名不能挤占有效记录",()=>{
  const [b,q]=fixture();
  q.channels[0].nets=["P","P"];
  expectCodes(b,q,"MISSING_CHANNEL");
});
test("有地面声明可延后地网",()=>{
  const [b,q]=fixture();
  b.pads.push(pad("GND",2,5),pad("GND",4,5));
  q.planes={GND:{anchor:"J.1",layers:[1,2],minNeck:.3}};
  expectCodes(b,q,"!MISSING_NET_ROUTE");
});
test("缺线与脱离焊盘分别记录",()=>{
  const [b,q]=fixture();
  b.tracks.pop();
  b.pads[0].x=.2;
  expectCodes(b,q,"MISSING_NET_ROUTE PAD_ANCHOR");
});
test("端点中心恰落圆形线帽边界",()=>{
  const [b,q]=fixture();
  b.pads[0].x=.9;
  expectCodes(b,q,"!PAD_ANCHOR");
});
test("缺少实体端点列表",()=>{
  const [b,q]=fixture();
  delete b.pads;
  expectCodes(b,q,"MISSING_TERMINALS");
});
test("同名断段不能拼成完整网络",()=>{
  const [b,q]=fixture();
  b.tracks.splice(0,1,track("P",1,1,3,1),track("P",5,1,9,1));
  expectCodes(b,q,"DISJOINT_COPPER MISSING_SIGNAL_PATH");
});
test("高速网有余量",()=>{
  const [b,q]=fixture();
  q.highSpeed[0].maxLengthMm=9;
  expectCodes(b,q,"!SIGNAL_LENGTH SIGNAL_VIAS SIGNAL_LAYER");
});
test("高速主干三项超限",()=>{
  const [b,q]=fixture();
  through(b);
  q.highSpeed[0].maxLengthMm=7;
  expectCodes(b,q,"SIGNAL_LENGTH SIGNAL_LAYER SIGNAL_VIAS");
});
test("高速双层主干等于限制",()=>{
  const [b,q]=fixture();
  through(b);
  Object.assign(q.highSpeed[0],{maxVias:1,allowedLayers:[1,2]});
  expectCodes(b,q,"!SIGNAL_LENGTH SIGNAL_LAYER SIGNAL_VIAS");
});
test("高速网无预算",()=>{
  const [b,q]=fixture();
  q.highSpeed=[{net:"P"}];
  expectCodes(b,q,"MISSING_HIGH_SPEED_LIMITS");
});
test("在未拆分主干加支路不许补长度",()=>{
  const [b,q]=fixture();
  b.tracks.push(track("P",5,1,5,.5));
  expectCodes(b,q,"MISSING_SIGNAL_PATH");
});
test("指定地孔在半径内",()=>{
  const [b,q]=fixture();
  reference(b,q,.8);
  expectCodes(b,q,"!RETURN_DISTANCE MISSING_RETURN_VIA");
});
test("地孔超过半径",()=>{
  const [b,q]=fixture();
  reference(b,q,1.1);
  expectCodes(b,q,"RETURN_DISTANCE");
});
test("地孔恰在半径",()=>{
  const [b,q]=fixture();
  reference(b,q,1);
  expectCodes(b,q,"!RETURN_DISTANCE MISSING_RETURN_VIA");
});
test("回流孔不存在",()=>{
  const [b,q]=fixture();
  reference(b,q,1);
  b.vias.pop();
  expectCodes(b,q,"MISSING_RETURN_VIA");
});
test("更近的异参考孔不能消警",()=>{
  const [b,q]=fixture();
  reference(b,q,2);
  b.vias.push(via("AGND",5,1.7));
  expectCodes(b,q,"RETURN_DISTANCE");
});
test("阻抗位于目标值",()=>{
  const [b,q]=fixture();
  impedance(b,q,50);
  expectCodes(b,q,"!IMPEDANCE MISSING_IMPEDANCE_EVIDENCE");
});
test("阻抗偏低超过容差",()=>{
  const [b,q]=fixture();
  impedance(b,q,44);
  expectCodes(b,q,"IMPEDANCE");
});
test("阻抗上限包含端点",()=>{
  const [b,q]=fixture();
  impedance(b,q,55);
  expectCodes(b,q,"!IMPEDANCE MISSING_IMPEDANCE_EVIDENCE");
});
test("未提供叠层依据",()=>{
  const [b,q]=fixture();
  impedance(b,q,50);
  delete b.impedance[0].stackup;
  expectCodes(b,q,"MISSING_IMPEDANCE_EVIDENCE");
});
test("旧版理想读数不能抵消新版越限",()=>{
  const [b,q]=fixture();
  impedance(b,q,56);
  b.impedance.unshift({...b.impedance[0],revision:"old",ohm:50});
  expectCodes(b,q,"IMPEDANCE");
});
test("差分各项有裕量",()=>{
  const [b,q]=fixture();
  Object.assign(q.differentialPairs[0],{maxSkewMm:.1,minGapMm:.2,maxGapMm:.4,minCoverage:.9});
  expectCodes(b,q,"!PAIR_GAP PAIR_SKEW PAIR_COVERAGE");
});
test("线对间隙过小且长度不等",()=>{
  const [b,q]=fixture();
  q.differentialPairs[0].minGapMm=.31;
  q.differentialPairs[0].maxGapMm=.4;
  b.tracks[1].x1=b.pads[3].x=8;
  expectCodes(b,q,"PAIR_GAP PAIR_SKEW PAIR_COVERAGE");
});
test("等长线对满覆盖且间隙等于上下限",()=>{
  const [b,q]=fixture();
  q.differentialPairs[0].minCoverage=1;
  expectCodes(b,q,"!PAIR_GAP PAIR_SKEW PAIR_COVERAGE");
});
test("缺少偏差预算",()=>{
  const [b,q]=fixture();
  delete q.differentialPairs[0].maxSkewMm;
  expectCodes(b,q,"MISSING_PAIR_RULE");
});
test("异层投影重合不能冒充耦合",()=>{
  const [b,q]=fixture();
  b.tracks[1].layer=b.pads[2].layer=b.pads[3].layer=2;
  q.channels=[];
  expectCodes(b,q,"PAIR_COVERAGE");
});
test("背面本体留在对侧",()=>{
  const [b,q]=fixture();
  body(b,1.2);
  b.parts[0].layer=2;
  expectCodes(b,q,"!BODY_CROSSING");
});
test("同面无关线路穿过",()=>{
  const [b,q]=fixture();
  body(b,1.2);
  expectCodes(b,q,"BODY_CROSSING");
});
test("轨迹与本体边界相切",()=>{
  const [b,q]=fixture();
  body(b,2);
  expectCodes(b,q,"!BODY_CROSSING");
});
test("本体宽度缺失",()=>{
  const [b,q]=fixture();
  body(b,1);
  delete b.parts[0].width;
  expectCodes(b,q,"MISSING_BODY");
});
test("拆开并倒置线段仍识别穿件",()=>{
  const [b,q]=fixture();
  body(b,1);
  b.tracks.splice(0,1,track("P",5,1,1,1),track("P",9,1,5,1));
  expectCodes(b,q,"BODY_CROSSING");
});
test("双层过孔正常换层",()=>{
  const [b,q]=fixture();
  through(b);
  expectCodes(b,q,"!NO_LAYER_CHANGE");
});
test("单层孤孔提示复核",()=>{
  const [b,q]=fixture();
  b.vias.push(via("P",4,1));
  expectCodes(b,q,"NO_LAYER_CHANGE");
});
test("测试孔仅接一层也受保护",()=>{
  const [b,q]=fixture();
  b.vias.push({...via("P",4,1),test:true});
  expectCodes(b,q,"!NO_LAYER_CHANGE");
});
test("孔径字段缺失",()=>{
  const [b,q]=fixture();
  b.vias.push({x:4,y:1,net:"P",diameter:.3});
  expectCodes(b,q,"MISSING_VIA");
});
test("同层两根线不能充当两层",()=>{
  const [b,q]=fixture();
  through(b);
  b.tracks[1].layer=1;
  expectCodes(b,q,"NO_LAYER_CHANGE");
});
test("密脚留足盘外直段",()=>{
  const [b,q]=fixture();
  dense(b,q,2);
  b.pads[1].x=2;
  b.pads[1].y=.5;
  expectCodes(b,q,"!DENSE_ESCAPE PAD_SHADOW");
});
test("弯点在盘内",()=>{
  const [b,q]=fixture();
  dense(b,q,1.2);
  expectCodes(b,q,"PAD_SHADOW");
});
test("出盘直段恰达预算",()=>{
  const [b,q]=fixture();
  dense(b,q,1.7);
  b.pads[1].x=2;
  b.pads[1].y=.5;
  expectCodes(b,q,"!DENSE_ESCAPE PAD_SHADOW");
});
test("密脚缺盘形",()=>{
  const [b,q]=fixture();
  dense(b,q,1.7);
  delete b.pads[0].height;
  expectCodes(b,q,"MISSING_ESCAPE_PAD");
});
test("拆分短出线不能虚增盘外长度",()=>{
  const [b,q]=fixture();
  dense(b,q,1.6);
  b.tracks.splice(0,1,track("P",1,1,1.3,1),track("P",1.6,1,1.3,1));
  expectCodes(b,q,"DENSE_ESCAPE");
});
test("间距超过耦合筛选窗",()=>{
  const [b,q]=fixture();
  parallel(q,7);
  q.parallelGapMm=.29;
  expectCodes(b,q,"!ADJACENT_PARALLEL");
});
test("长距离近邻平行",()=>{
  const [b,q]=fixture();
  parallel(q,7);
  expectCodes(b,q,"ADJACENT_PARALLEL");
});
test("平行长度恰好达限",()=>{
  const [b,q]=fixture();
  parallel(q,8);
  expectCodes(b,q,"!ADJACENT_PARALLEL");
});
test("缺少并行间距",()=>{
  const [b,q]=fixture();
  parallel(q,7);
  delete q.parallelGapMm;
  expectCodes(b,q,"MISSING_PARALLEL_RULE");
});
test("两根平行线错位拆分后仍累计",()=>{
  const [b,q]=fixture();
  parallel(q,7);
  b.tracks=[track("P",1,1,4,1),track("P",9,1,4,1),track("N",5,1.5,1,1.5),track("N",5,1.5,9,1.5)];
  expectCodes(b,q,"ADJACENT_PARALLEL");
});

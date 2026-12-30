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

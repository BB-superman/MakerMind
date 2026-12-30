import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureProcess} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-process.mjs';

function example() {
  const parts = [2,12].map((x,i)=>({ref:'U'+i,x,y:4,width:2,height:3,layer:1,angle:0}));
  const tracks = ['V','G'].map((net,i)=>({net,x1:2,y1:3+2*i,x2:12,y2:3+2*i,width:0.5,layer:1}));
  const pads = parts.flatMap(({ref,x})=>tracks.map(({net,y1},i)=>({
    ref,pin:i+1,x,y:y1,width:1,height:1,layer:1,net
  })));
  const board = {width:14,height:8,parts,pads,tracks,vias:[]};
  const rules = {layers:2,minClearance:0.2,minEdge:0.5,minWidth:0.25,minAssembly:0.3,
    minAnnular:0.1,minDrill:0.2,copperThicknessMm:0.035,maxCurrentDensityAmm2:50,
    supplies:[{net:'V',returnNet:'G',currentA:0.5,maxDropV:0.02,maxLossW:0.01,maxLoopMm:25}]};
  return {board,rules,run:(stage='prePour')=>measureProcess(board,rules,stage)};
}
const codes = result => result.issues.map(i=>i.code);

test('dedicated two-conductor supply, DC units, no mutation or manufacturing authorization',()=>{
  const {board,rules,run} = example(), before = structuredClone({board,rules});
  const result = run('final');
  assert.deepEqual(result.metrics,{manufacturing:100,power:100});
  assert.deepEqual(result.issues,[]);
  const [m] = result.measurements.supplies;
  assert.equal(m.estimate,true);
  assert.equal(m.loopMm,20);
  assert.ok(Math.abs(m.dropV-0.5*1.724e-5*20/(0.5*0.035))<1e-12);
  assert.equal(m.lossW,m.dropV*0.5);
  assert.equal(result.measurements.productionEligible,false);
  assert.deepEqual({board,rules},before);
});

test('crossing, contained pad, layer isolation, rotation and opposite-side assembly',()=>{
  const {board,run} = example();
  const line = {net:'X',layer:2,x1:7,y1:1,x2:7,y2:7,width:0.3};
  board.tracks.push(line);
  assert.equal(run().metrics.manufacturing,100);
  line.layer=1;
  assert.equal(run().issues.filter(i=>i.code==='minClearance').length,2);
  Object.assign(line,{x1:1.9,y1:3,x2:2.1,y2:3});
  board.pads[0].angle=45;
  assert.ok(codes(run()).includes('minClearance'));
  board.parts[1].x=3;
  assert.ok(codes(run()).includes('minAssembly'));
  board.parts[1].layer=2;
  assert.ok(!codes(run()).includes('minAssembly'));
});

test('equal thresholds inclusive, via on all layers, signed edge clearance',()=>{
  const {board,rules,run} = example();
  Object.assign(rules,{minWidth:0.5,minClearance:1,minEdge:1.5,minAssembly:8});
  const via = {net:'V',x:6,y:3,diameter:0.4,drill:0.2};
  board.vias.push(via);
  assert.equal(run().metrics.manufacturing,100);
  assert.deepEqual(codes(run()),['viaBarrel']);
  Object.assign(rules,{boardThicknessMm:1.6,platingMm:0.025});
  assert.equal(run().measurements.supplies[0].loopMm,21.6);
  board.tracks.push({net:'Y',layer:2,x1:5,y1:3,x2:7,y2:3,width:0.2});
  assert.ok(codes(run()).includes('minClearance'));
  Object.assign(via,{x:0,diameter:0.2,drill:0.15});
  const result=run();
  assert.equal(result.metrics.manufacturing,0);
  assert.equal(result.measurements.minimum.minEdge,-0.1);
  for (const code of ['minDrill','minAnnular','minWidth','minEdge'])
    assert.ok(result.issues.some(i=>i.code===code && i.severity==='hard'));
});

test('power estimates are advisory, severity and penalty use the worst limit',()=>{
  const {rules,run}=example();
  Object.assign(rules.supplies[0],{maxDropV:0.005,maxLoopMm:5,maxLossW:0.002});
  rules.maxCurrentDensityAmm2=20;
  const result=run();
  assert.deepEqual(codes(result),['loopMm','dropV','lossW','currentDensityAmm2']);
  assert.ok(result.issues.every(i=>i.severity==='quality' && i.actual>i.required));
  assert.deepEqual(result.metrics,{manufacturing:100,power:25});
});

test('missing evidence, unsupported polygons, malformed layer and unrouted stages stay unknown',()=>{
  assert.deepEqual(measureProcess({}, {}, 'final').metrics,{manufacturing:null,power:null});
  const {board,rules,run}=example();
  assert.equal(run('placement').metrics.power,null);
  delete rules.copperThicknessMm;
  assert.deepEqual(run().metrics,{manufacturing:100,power:null});
  board.pours=[{net:'G'}];
  assert.equal(run('postPour').metrics.manufacturing,null);
  delete board.pours;
  board.tracks[1].layer=3;
  assert.ok(codes(run()).includes('geometry.tracks'));
  board.tracks[1].layer=1;
  delete rules.minWidth;
  assert.ok(codes(run()).includes('rule.minWidth'));
});

test('cannot inflate score with disconnected stubs, missing returns or duplicate supplies',()=>{
  const {board,rules,run}=example();
  board.tracks[1].x2=9;
  assert.equal(run().metrics.power,null);
  board.tracks[1].x2=12;
  board.tracks.push({...board.tracks[0],y1:6.8,y2:6.8});
  assert.deepEqual(codes(run()),['supplyPath']);
  board.tracks.pop();
  rules.supplies.push({...rules.supplies[0]});
  assert.equal(run().metrics.power,null);
  rules.supplies=[];
  assert.equal(run().metrics.power,null);
  board.tracks=[];
  assert.equal(run().metrics.manufacturing,null);
});

// Synthetic arithmetic fixture only. No external measurement is performed here.
function planeFixture() {
  const fixture = example(), {board,rules}=fixture;
  rules.planes={G:{anchor:'U0.2',layers:[1,2],minNeck:0.3}};
  rules.supplies[0].ref='U1';
  board.revision='unit-r1';
  board.returnPaths=[{revision:board.revision,source:'unit-only',net:'V',returnNet:'G',
    anchor:'U0.2',ref:'U1',layer:2,resistanceOhm:0.003,lengthMm:12,minSectionMm2:0.01,minNeckMm:0.3}];
  return fixture;
}

test('plane return evidence replaces visible stubs and preserves feed checks',()=>{
  const {board,run}=planeFixture();
  assert.equal(run('prePour').metrics.power,null);
  const result=run('postPour');
  assert.equal(result.metrics.power,100);
  const [row]=result.measurements.supplies;
  assert.equal(row.loopMm,22);
  assert.equal(row.currentDensityAmm2,50);
  assert.deepEqual(row.returnPath,board.returnPaths[0]);
  assert.ok(Math.abs(row.dropV-0.5*(0.003+1.724e-5*10/0.0175))<1e-12);
  board.tracks.pop();
  assert.deepEqual(run('final').metrics,result.metrics);
  board.tracks[0].x2=9;
  assert.equal(run('final').metrics.power,null);
});

test('plane declaration or unbound data cannot supply missing resistance',()=>{
  for (const patch of [{source:''},{revision:'old'},{ref:'U0'},{net:'X'},{returnNet:'V'},
    {anchor:'U0.1'},{layer:3},{lengthMm:9},{minSectionMm2:0},{resistanceOhm:undefined},
    {resistanceOhm:0},{resistanceOhm:NaN},{minNeckMm:null}]) {
    const {board,run}=planeFixture();
    Object.assign(board.returnPaths[0],patch);
    assert.equal(run('final').metrics.power,null,JSON.stringify(patch));
  }
  const {board,run}=planeFixture();
  board.returnPaths.push({...board.returnPaths[0]});
  assert.equal(run('final').metrics.power,null);
  delete board.returnPaths;
  assert.deepEqual(codes(run('postPour')),['planeReturnEvidence']);
});

test('measured neck failure is distinct from advisory loss estimates',()=>{
  const {board,run}=planeFixture();
  board.returnPaths[0].minNeckMm=0.28;
  board.returnPaths[0].resistanceOhm=0.2;
  const result=run('final');
  assert.equal(result.metrics.power,0);
  assert.ok(result.issues.some(i=>i.code==='planeNeck' && i.severity==='hard'));
  assert.ok(result.issues.some(i=>i.code==='lossW' && i.severity==='quality'));
});


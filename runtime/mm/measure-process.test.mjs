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

// A single via on the feed exercises both process minima and barrel accounting.
function withVia() {
  const f=example();
  f.board.vias.push({net:'V',x:6,y:3,diameter:0.6,drill:0.3});
  Object.assign(f.rules,{boardThicknessMm:1.6,platingMm:0.025});
  return f;
}

test('process minima have positive margins on populated board',()=>{
  const result=withVia().run();
  assert.deepEqual(result.issues,[]);
  assert.equal(result.metrics.manufacturing,100);
  const m=result.measurements.minimum;
  assert.ok(m.minAnnular>0.1 && m.minDrill>0.2 && m.minWidth>0.25 && m.minEdge>0.5);
});

const minima={minEdge:1.5,minWidth:0.5,minClearance:1,minAssembly:8,minDrill:0.3,minAnnular:0.15};
test('process minimum violations isolated by one micrometre',()=>{
  for (const [key,actual] of Object.entries(minima)) {
    const {rules,run}=withVia();
    rules[key]=actual+0.001;
    const result=run();
    const failures=result.issues.filter(i=>i.severity==='hard');
    assert.equal(result.metrics.manufacturing,0,key);
    assert.ok(failures.length && failures.every(i=>i.code===key && Math.abs(i.actual-actual)<1e-9),key);
  }
});

test('all six process minima allow equality',()=>{
  const {rules,run}=withVia();
  Object.assign(rules,minima);
  const result=run();
  assert.equal(result.metrics.manufacturing,100);
  assert.deepEqual(result.measurements.nearPairMinimum,{minAssembly:8,minClearance:1});
});

test('missing process minima do not default to zero',()=>{
  for (const key of Object.keys(minima)) {
    const {rules,run}=withVia();
    delete rules[key];
    const result=run();
    assert.equal(result.metrics.manufacturing,null,key);
    assert.ok(codes(result).includes('rule.'+key));
  }
});

test('invalid dimensions and hidden geometry cannot remove a process limit',()=>{
  for (const key of Object.keys(minima)) {
    const {rules,run}=withVia();
    rules[key]=-1;
    assert.equal(run().metrics.manufacturing,null,key);
  }
  const {board,run}=withVia();
  board.parts[1].ref=board.parts[0].ref;
  board.vias[0].toLayer=1;
  board.tracks[0].width=NaN;
  board.pads[0].shape='polygon';
  const result=run();
  for (const kind of ['parts','vias','tracks','pads']) assert.ok(codes(result).includes('geometry.'+kind));
  assert.equal(result.metrics.manufacturing,null);
});

test('current density drop length and loss admit exact limits',()=>{
  const {rules,run}=example();
  const resistance=20*1.724e-5/(0.5*0.035);
  Object.assign(rules.supplies[0],{maxDropV:0.5*resistance,maxLoopMm:20,maxLossW:0.25*resistance});
  rules.maxCurrentDensityAmm2=0.5/(0.5*0.035);
  const result=run();
  assert.deepEqual(result.issues,[]);
  assert.equal(result.metrics.power,100);
});

test('missing rail inputs block each estimate independently',()=>{
  for (const key of ['currentA','maxDropV','maxLoopMm','maxLossW','maxCurrentDensityAmm2',
    'copperThicknessMm','boardThicknessMm','platingMm']) {
    const {rules,run}=withVia();
    delete (key in rules ? rules : rules.supplies[0])[key];
    const result=run();
    assert.equal(result.metrics.power,null,key);
    assert.ok(result.issues.some(i=>i.severity==='unknown' && i.source==='power'));
  }
});

test('reversing and splitting supply tracks cannot improve any estimate',()=>{
  const {board,rules,run}=example();
  Object.assign(rules.supplies[0],{maxDropV:0.005,maxLoopMm:5,maxLossW:0.002});
  rules.maxCurrentDensityAmm2=20;
  const baseline=run();
  board.tracks=board.tracks.flatMap(t=>[{...t,x1:7,x2:2},{...t,x1:12,x2:7}]);
  const split=run();
  assert.deepEqual(split.measurements.supplies,baseline.measurements.supplies);
  assert.deepEqual(codes(split),['loopMm','dropV','lossW','currentDensityAmm2']);
  assert.equal(split.metrics.power,baseline.metrics.power);
});

test('tangent feed contact connects and a small air gap does not',()=>{
  const {board,run}=example();
  board.tracks[0].x2=11.25;
  assert.equal(run().metrics.power,100);
  board.tracks[0].x2-=0.001;
  assert.deepEqual(codes(run()),['supplyPath']);
});

test('plane evidence above minimum and at exact neck both accepted',()=>{
  const {board,run}=planeFixture();
  for (const neck of [0.4,0.3]) {
    board.returnPaths[0].minNeckMm=neck;
    const result=run('final');
    assert.deepEqual(result.issues,[]);
    assert.equal(result.metrics.power,100);
  }
});

test('missing plane neck or source cannot be replaced by residual tracks',()=>{
  for (const key of ['minNeckMm','source','resistanceOhm','lengthMm','minSectionMm2']) {
    const {board,run}=planeFixture();
    delete board.returnPaths[0][key];
    const result=run('final');
    assert.deepEqual(codes(result),['planeReturnEvidence']);
    assert.equal(result.metrics.power,null);
  }
});

test('barrel bottleneck contributes density and length even without layer change',()=>{
  const {rules,run}=withVia();
  rules.platingMm=0.005;
  rules.supplies[0].maxLoopMm=21;
  const result=run();
  assert.ok(codes(result).includes('currentDensityAmm2'));
  assert.ok(codes(result).includes('loopMm'));
  assert.ok(result.measurements.supplies[0].resistanceOhm>20*1.724e-5/(0.5*0.035));
});

test('barrel current density equality uses the annulus of plated metal',()=>{
  const {rules,run}=withVia();
  rules.platingMm=0.005;
  rules.maxCurrentDensityAmm2=0.5/(Math.PI*0.005*0.305);
  const result=run();
  assert.equal(result.metrics.power,100);
  assert.deepEqual(result.issues,[]);
});

test('zero plating and unsupported blind vias cannot hide barrel losses',()=>{
  const {board,rules,run}=withVia();
  rules.platingMm=0;
  assert.deepEqual(codes(run()),['viaBarrel']);
  rules.platingMm=0.025;
  board.vias[0].fromLayer=1;
  assert.equal(run().metrics.power,null);
});

test('omitting a supply return network keeps connectivity unknown',()=>{
  const {rules,run}=example();
  delete rules.supplies[0].returnNet;
  assert.deepEqual(codes(run()),['supplyInput']);
  assert.equal(run().metrics.power,null);
});

test('exact plane minimum is accepted and one micrometre below is not',()=>{
  const {board,run}=planeFixture();
  assert.equal(run('final').metrics.power,100);
  board.returnPaths[0].minNeckMm-=0.001;
  assert.deepEqual(codes(run('final')),['planeNeck']);
});


test('broken return leaves dedicated rail unverified',()=>{
  const {board,run}=example();
  board.tracks[1].x2=10;
  assert.deepEqual(codes(run()),['supplyPath']);
});

test('plane path cannot be shorter than its terminal separation',()=>{
  const {board,run}=planeFixture();
  board.returnPaths[0].lengthMm=10;
  assert.equal(run('final').metrics.power,100);
  board.returnPaths[0].lengthMm=9.999;
  assert.deepEqual(codes(run('final')),['planeReturnEvidence']);
});

test('measured return outside declared plane layers rejected',()=>{
  const {rules,run}=planeFixture();
  rules.planes.G.layers=[1];
  assert.deepEqual(codes(run('final')),['planeReturnEvidence']);
});

test('library pad spacing never exempts touching pads or tracks',()=>{
  const {board,rules,run}=example()
  board.tracks=[]
  board.pads=board.pads.slice(0,2)
  const [a,b]=board.pads
  a.id='x'
  b.id='y'
  b.y=4.1
  assert.ok(codes(run('placement')).includes('minClearance'))
  rules.libraryPadPairs=[{ref:a.ref,ids:['x','y'],gapMil:3.937,source:'native'}]
  assert.ok(!codes(run('placement')).includes('minClearance'))
  b.y=4
  assert.ok(codes(run('placement')).includes('minClearance'))
  b.y=4.1
  board.tracks=[{x1:2,x2:4,y1:3.55,y2:3.55,layer:1,width:.3,net:'G'}]
  assert.ok(codes(run()).includes('minClearance'))
})

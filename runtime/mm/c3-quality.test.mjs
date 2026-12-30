import {boardQuality} from "../../resources/easyeda/skills/makermind-hardware/scripts/board-quality.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const line=(x1,y1,x2,y2,net="A",layer=1)=>({x1,y1,x2,y2,net,layer});
test("RT-11B cannot be evaded by cutting a long diagonal into reversed segments",()=>{
 const tracks=[line(0,0,60,60),line(120,120,60,60)];
 assert.equal(boardQuality({tracks}).metrics.longDiagonal,1);
 tracks[1].layer=2;
 assert.equal(boardQuality({tracks}).metrics.longDiagonal,0);
});
test("RT-31 counts bends along a chain, splitting at branches",()=>{
 const tracks=Array.from({length:6},(_,i)=>line(i*50,Math.floor(i/2)*50,(i+1)*50,Math.floor((i+1)/2)*50));
 assert.equal(boardQuality({tracks}).metrics.pathBends,1);
 tracks.push(line(150,50,150,0));
 assert.equal(boardQuality({tracks}).metrics.pathBends,0);
});
test("ground policy, return distance, pad envelope and alignment are independent",()=>{
 const b={tracks:[line(0,0,50,0,"GND")],vias:[{net:"A",x:0,y:0}],pads:[{ref:"C",num:"1",x:0,y:0,w:10,h:10}]};
 const r=boardQuality(b,{plane:true,groups:[["C","R"]],place:{C:[0,0,0],R:[20,20,90]}});
 assert.deepEqual(r.blockers,["groundTrace"]);
 assert.equal(r.metrics.misaligned,1);
 assert.equal(r.metrics.returnVia,1);
 assert.equal(r.metrics.viaInPadEnvelope,1);
 b.vias.push({net:"GND",x:20,y:0});
 assert.equal(boardQuality(b).metrics.returnVia,0);
});
test("right angles and acute foldbacks detected separately from zero-length copper",()=>{
 const r=boardQuality({tracks:[line(0,0,10,0),line(10,0,10,10),line(10,10,20,0),line(0,0,0,0)]});
 assert.deepEqual(r.blockers,["zero","right","acute"]);
});
test("only declared arrays and net limits receive pitch and neck checks",()=>{
 const board={tracks:[{...line(0,0,30,0),width:10},{...line(30,0,60,0),width:6}]};
 const place={a:[0,0,0],b:[10,0,0],c:[23,0,0]},groups=[["a","b","c"]];
 assert.equal(boardQuality(board,{place,groups}).metrics.pitch,0);
 const q=boardQuality(board,{place,arrays:groups,minWidthMil:{A:8,B:10}});
 assert.equal(q.metrics.pitch,1);
 assert.equal(q.narrowest.A.index,1);
 assert.deepEqual(q.blockers,["narrow"]);
 assert.deepEqual(q.unverified,[{net:"B",check:"width"}]);
 assert.equal(boardQuality(board,{groups}).unverified.length,1);
});
test("generic wish geometry keeps a local assessment without external scoring",async t=>{
 const {scoreLayout}=await import("./layout-score.mjs");
 const {mkdtempSync,readFileSync}=await import("node:fs");
 const {join}=await import("node:path");
 const {tmpdir}=await import("node:os");
 const dir=mkdtempSync(join(tmpdir(),"mm-score-"));
 const old=process.env.MAKERMIND_LAYOUT_SKILL;
 t.after(()=>{if(old===undefined)delete process.env.MAKERMIND_LAYOUT_SKILL;else process.env.MAKERMIND_LAYOUT_SKILL=old});
 process.env.MAKERMIND_LAYOUT_SKILL=dir;
 const result=await scoreLayout({name:"RC",pcb:{place:{},tracks:[{net:"A",layer:1,width:10,points:[[0,0],[120,120]]}]}},{footprints:[]},dir);
 assert.equal(result.status,"unavailable");
 assert.equal(result.quality.metrics.longDiagonal,1);
 assert.deepEqual(JSON.parse(readFileSync(join(dir,"board-quality.json"))).blockers,["longDiagonal"]);
});

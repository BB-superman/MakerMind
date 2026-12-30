import {test} from "node:test";
import assert from "node:assert/strict";
import {repairBends,reviewCopper} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
const native={placement:[],pcb:{components:{}}};
const text=(locked=false,tee=false)=>{
  const line=(id,x,y,u,v)=>JSON.stringify({type:"LINE",id})+"||"+JSON.stringify({layerId:1,
    startX:x,startY:y,endX:u,endY:v,width:4,netName:id==="other"?"B":"A",locked:locked&&id==="left"})+"|";
  return ['{"type":"DOCHEAD"}||{"docType":"PCB"}|',line("left",0,20,0,0),line("mid",0,0,40,0),
    line("right",40,0,40,20),line("other",15,-9,25,-9),...(tee?[line("arm",0,0,0,-20)]:[])].join("\n");
};
test("sliding a bend preserves a collinear T and all outer anchors",()=>{
  for(const tee of [false,true]){
    const r=repairBends(text(false,tee),native);
    assert.equal(r.remaining,0);
    assert.equal(r.edits[0].ids.length,tee?4:3);
    assert.equal(reviewCopper(r.text,native,[]).conflicts.length,0);
    const [,a,b,c,,d]=r.text.split("\n").map(s=>JSON.parse(s.split("||")[1].slice(0,-1)));
    assert.deepEqual([a.startY,a.endY,b.startY,b.endY,c.startY,c.endY],[20,1,1,1,1,20]);
    if(tee)assert.deepEqual([d.startY,d.endY],[1,-20]);
    assert.equal(repairBends(r.text,native).text,r.text);
  }
});
test("blocked, locked and anchored ends stay fixed",()=>{
  assert.equal(repairBends(text(true),native).text,text(true));
  assert.equal(repairBends(text(),native,{blocked:["mid"]}).text,text());
  assert.equal(repairBends(text(),{placement:[{pads:[{at:[0,0]}]}]}).text,text());
});

test("10 mil search accounts for pads on the same layer and through vias",()=>{
  const input=text().split("\n").slice(0,-1).join("\n");
  const pad={x:20,y:-12,w:8,h:6,net:"B",layer:1};
  const run=(pads,vias=[])=>repairBends(input,native,{limit:10,geometry:{pads,vias}});
  assert.equal(run([pad]).edits[0].offsetMil,3);
  assert.equal(run([{...pad,layer:2}]).text,input);
  assert.equal(run([{...pad,layer:12}]).edits[0].offsetMil,3);
  assert.equal(run([],[{x:20,y:-12,width:8,net:"B"}]).edits[0].offsetMil,4);
  assert.equal(run([pad,{...pad,y:16}]).text,input);
  assert.equal(run([{...pad,net:"A"}]).text,input);
});

test("via movement preserves anchors on both layers and refuses locked and branched vias",()=>{
  const record=(type,id,body)=>JSON.stringify({type,id})+"||"+JSON.stringify(body)+"|";
  const line=(layerId,endX)=>record("LINE","l"+layerId+endX,{netName:"A",layerId,width:4,startX:100,startY:100,endX,endY:100});
  const input=[record("DOCHEAD","pcb",{docType:"PCB"}),
    record("VIA","v",{netName:"A",viaType:"NORMAL",centerX:100,centerY:100,viaDiameter:16,holeDiameter:8,locked:false}),
    line(1,40),line(2,160)].join("\n");
  const geometry={outlinePts:[{x:0,y:0},{x:200,y:0},{x:200,y:200},{x:0,y:200}],
    outline:{x1:0,y1:0,x2:200,y2:200},pads:[{x:111,y:114,w:4,h:4,layer:2,net:"B"}],vias:[]};
  const run=src=>repairBends(src,native,{viaMode:true,geometry,limit:10});
  const result=run(input);
  assert.equal(result.edits.length,1);
  const [,via,a,b]=result.text.split("\n").map(row=>JSON.parse(row.split("||")[1].slice(0,-1)));
  assert.ok(via.centerX<100);
  assert.deepEqual([a.startX,b.startX,a.endX,b.endX,via.holeDiameter,via.viaDiameter],[via.centerX,via.centerX,40,160,8,16]);
  for(const src of [input.replace("false","true"),input+"\n"+line(1,170)])assert.equal(run(src).text,src);
});

import {endpointConflicts} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
test("swap diagonal and straight escapes without changing outer endpoints",()=>{
  const row=(id,x,y,u,v)=>JSON.stringify({type:"LINE",id})+"||"+JSON.stringify({
    netName:"A",layerId:1,width:4,startX:x,startY:y,endX:u,endY:v})+"|";
  const input=['{"type":"DOCHEAD"}||{"docType":"PCB"}|',row("first",50,50,80,50),row("second",100,70,80,50)].join("\n");
  const geometry={outline:{x1:0,y1:0,x2:200,y2:200},vias:[],pads:[{layer:1,x:80,y:42,w:6,h:6,net:"B"}]};
  const run=blocked=>repairBends(input,native,{limit:10,fanout:true,geometry,blocked});
  assert.equal(run(["first"]).text,input);
  const result=run([]);
  assert.equal(result.edits.length,1);
  const [,a,b]=result.text.split("\n").map(x=>JSON.parse(x.split("||")[1].slice(0,-1)));
  assert.deepEqual([a.startX,a.startY,b.startX,b.startY],[50,50,100,70]);
  assert.deepEqual([a.endX,a.endY,b.endX,b.endY],[70,70,70,70]);
});
test("only net-matched pad centre conflicts count as anchored",()=>{
  const geometry={tracks:[{net:"A",x1:20,y1:25,x2:90,y2:25,width:10,layer:1}],
    vias:[],pads:[{ref:"J",num:2,net:"B",layer:1,x:20,y:41,w:6,h:6}]};
  const inspect=net=>endpointConflicts(geometry,{placement:[{ref:"J",pads:[{at:[20,25],net,num:1}]}]});
  assert.equal(inspect("A").anchored[0].matches[0].gapMil,8);
  assert.equal(inspect("X").anchored.length,0);
});

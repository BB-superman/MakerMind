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

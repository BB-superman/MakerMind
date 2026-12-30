import {test} from "node:test";
import assert from "node:assert/strict";
import {verifyPour,spacingGroups} from "./c3-pour.mjs";
const rect=["R",20,1455,2160,1435,0,0];
const state={borders:[1,2].map(layer=>({layer,id:String(layer)})),
  fills:[1,2].map(layer=>({layer,parent:String(layer),count:17}))};
const text=[1,2].map(layerId=>JSON.stringify({type:"POUR",id:String(layerId)})+"||"+
  JSON.stringify({layerId,netName:"GND",path:[rect],keepIsland:false,pourType:{pourType:"SOLID"}})+"|").join("\n");
test("both ground pours require persistent nonempty fill associations and matching bounds",()=>{
  const report={rect,created:state,reopened:structuredClone(state)};
  assert.equal(verifyPour(report,text),true);
  for(const change of [{count:0},{count:12},{layer:2},{parent:"other"}]){
    const other=structuredClone(report);
    Object.assign(other.reopened.fills[0],change);
    assert.equal(verifyPour(other,text),false);
  }
  for(const modified of [text.replace("GND","VBUS"),text.replace("1455","1555"),text.replace("false","true")])
    assert.equal(verifyPour(report,modified),false);
});
test("spacing classification keeps unknown D001 records",()=>{
  assert.deepEqual(spacingGroups(["track (A) is 7 mil from pad U1.3 (B)","pad R1.2 (B) is 9 mil from track (A)","unknown"].map(msg=>({msg,code:"D001"}))),
    {"pad-track":2,other:1});
});

import {isolatedGroundPads} from "./native-netdiff.mjs";
test("diagnostic pour only for unambiguous GND disconnects",()=>{
  const error={errorType:"No Connection",obj1Type:"SMD Pad",position:{x:170,y:1539.995}};
  const pad={num:"9",net:"GND",at:[170,1540]};
  const s={check:{state:"failed",violations:[error]},placement:[{ref:"U1",pads:[pad]}]};
  assert.deepEqual(isolatedGroundPads(s),["U1.9"]);
  pad.net="3V3";
  assert.deepEqual(isolatedGroundPads(s),[]);
  pad.net="GND";
  s.placement[0].pads.push(pad);
  assert.deepEqual(isolatedGroundPads(s),[]);
  s.placement[0].pads.pop();
  s.check.violations.push({...error,errorType:"Clearance"});
  assert.deepEqual(isolatedGroundPads(s),[]);
});

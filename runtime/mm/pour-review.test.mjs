import test from "node:test";
import assert from "node:assert/strict";
import {savedGround} from "./pour-review.mjs";

test("require filled geometry for the matching top ground boundary",()=>{
  const row=(type,id,data)=>JSON.stringify({type,id})+"||"+JSON.stringify(data)+"|";
  const border=row("POUR","g",{netName:"GND",layerId:1});
  const fill=(id,items)=>row("POURED",JSON.stringify(["POURED",id]),{pourFill:items});
  const area=[{fill:true,path:[[0,0,"L",10,0,10,10,0,0]]}];
  assert.equal(savedGround(border,"g").persisted,false);
  assert.equal(savedGround(border+"\n"+fill("g",[]),"g").persisted,false);
  assert.equal(savedGround(border+"\n"+fill("other",area),"g").persisted,false);
  assert.equal(savedGround(border+"\n"+fill("g",area),"g").persisted,true);
});

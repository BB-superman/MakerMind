import test from "node:test";
import assert from "node:assert/strict";
import {passiveEstimate} from "./c3-passives.mjs";

const part={id:"C1",symbol:"CAP",value:"100nF",footprint:"C0402",pins:{1:"3V3",2:"GND"}};
test("online 0402 estimate excludes discontinued, weak and mismatched listings",async()=>{
  const design={parts:[part,{...part,id:"C2",lcsc:"C12"}]};
  const result=await passiveEstimate(design,async(_,args)=>{
    assert.deepEqual(args.keywords,["100nF 0402"]);
    return [[ "100nF ±10% 16V 停产","100nF ±10% 6.3V","100nF ±10% 16V","100nF ±10% 16V" ]
      .map((description,i)=>({description,name:"MPN",code:"C"+i,packageName:"C0402",supplierPackage:i===2?"0603":"0402"}))];
  },null);
  assert.deepEqual(result.suggestions.map(s=>s.code),["C3"]);
  assert.equal(result.cost.subtotal,null);
  assert.equal(result.confirmed,false);
  assert.equal(part.lcsc,undefined);
});
test("missing online account leaves assigned parts and BOM unchanged",async()=>{
  const result=await passiveEstimate({parts:[part]},async()=>{throw Error("offline")});
  assert.deepEqual(result.missing,["C1"]);
  assert.equal(result.suggestions.length,0);
  assert.match(result.error,/不可用/);
});
test("previous RC parts are suggested only after fresh exact spec lookup",async()=>{
  const p={...part,footprint:"C0603"};
  for(const description of ["100nF ±10% 16V","1uF ±10% 16V"]){
    const result=await passiveEstimate({parts:[p]},async(_,args)=>[[
      {code:args.keywords[0]==="C14663"?"C14663":"C1",name:"MPN",packageName:"C0603",supplierPackage:"0603",
        description:args.keywords[0]==="C14663"?description:"100nF ±10% 16V"}
    ]],null);
    assert.equal(result.suggestions[0].code,description.startsWith("100n")?"C14663":"C1");
  }
});

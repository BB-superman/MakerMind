import test from "node:test";
import assert from "node:assert/strict";
import {placementReview} from "./c3-placement.mjs";
import {antennaConflicts} from "../../scripts/review-c3-routing.mjs";

test("physical pad instances sharing the same number are matched once each",()=>{
  const d={parts:[{}],pcb:{place:{U2:[100,100,270]}}};
  const g={footprints:[{ref:"U2",pads:[0,20].map(x=>({num:"49",net:"GND",at:[x,0]}))}]};
  const snap={check:{state:"failed",violations:[]},placement:[{ref:"U2",layer:1,at:[100,100,-90],
    pads:[80,100].map(y=>({num:"49",net:"GND",at:[100,y]}))}]};
  assert.equal(placementReview(d,g,snap).placementMatches,true);
  snap.placement[0].pads.pop();
  assert.equal(placementReview(d,g,snap).placementMatches,false);
});

test("antenna exclusion checks both layers, track width and via radius",()=>{
  const line=(type,p)=>JSON.stringify({type,id:"id"})+"||"+JSON.stringify({netName:"GND",...p})+"|";
  const track={layerId:2,startX:0,startY:9,endX:40,endY:9,width:4};
  const text=[line("LINE",track),line("LINE",{...track,layerId:11}),
    line("LINE",{...track,startY:1,endY:1}),line("VIA",{centerX:9,centerY:15,viaDiameter:4})].join("\n");
  assert.deepEqual(antennaConflicts(text,[10,10,30,30]).map(x=>x.type),["LINE","VIA"]);
});

import {verifyRegions} from "../../scripts/c3-regions.mjs";
test("both native region IDs must retain the locked boundary and all exclusions",()=>{
  const regions=[1,2].map(layer=>({layer,id:String(layer),rules:[6,5,7]}));
  const text=regions.map(({layer,id})=>JSON.stringify({type:"REGION",id})+"||"+JSON.stringify({
    layerId:layer,locked:true,regionType:"PROHIBIT",path:[["R",10,30,20,20,0,0]],
    prohibitType:["TRACK","COPPER","FILL"]
  })+"|").join("\n");
  const check=(source,list=regions)=>verifyRegions(source,[10,10,30,30],list);
  assert.ok(check(text));
  assert.ok(!check(text,regions.slice(1)));
  assert.ok(!check(text.replace("COPPER","OTHER")));
  assert.ok(!check(text.replace("10,30","10,10")));
});

test("bound resistors must match both native documents and physical copper",()=>{
  const part={id:"R5",value:"10k",ic:"0603WAF1002T5E",lcsc:"C25804",pins:{1:"EN",2:"3V3"}};
  const d={parts:[part],pcb:{place:{R5:[0,0,0]}}};
  const pads=Object.entries(part.pins).map(([num,net])=>({num,net,at:[Number(num),0]}));
  const g={footprints:[{ref:"R5",pads}]};
  const doc=()=>({components:[{props:{Designator:"R5","Supplier Part":part.lcsc,
    "Manufacturer Part":part.ic,"Supplier Footprint":"0603",Value:"10kΩ"},pinInfoMap:structuredClone(pads)}]});
  const snap={sch:doc(),pcb:doc(),placement:[{ref:"R5",layer:1,at:[0,0,0],pads:structuredClone(pads)}],
    check:{state:"passed",violations:[]}};
  assert.equal(placementReview(d,g,snap).placementMatches,true);
  for(const side of ["sch","pcb"]){
    for(const key of ["Supplier Part","Manufacturer Part","Supplier Footprint","Value"]){
      const wrong=structuredClone(snap);
      wrong[side].components[0].props[key]="wrong";
      assert.ok(placementReview(d,g,wrong).issues.includes("R5 "+side+" "+key));
    }
  }
  snap.sch.components[0].pinInfoMap[0].net="GND";
  snap.placement[0].pads.pop();
  assert.deepEqual(placementReview(d,g,snap).bindings[0].issues,["sch pins","physical pads"]);
});

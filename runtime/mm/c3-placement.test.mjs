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

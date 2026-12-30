import {escapeReview} from "./c3-escape-review.mjs";
import test from "node:test";
import assert from "node:assert/strict";
function review(width,angle=0,net="NC",layer=1){
  const pads=[-1,0,1].map(i=>({num:String(i),net:i<0?net:i?"GND":"DP",layer:i<0?layer:1,
    shape:"RECT",angle,width,height:50,at:angle?[0,i*19.685]:[i*19.685,0]}));
  return escapeReview({footprints:[{ref:"J",pads}]}).conflicts.find(c=>c.net==="DP");
}
test("opposing NC and GND obstruct a round end on either axis",()=>{
  for(const angle of [0,90]){
    assert.equal(review(11.811,angle).status,"no-round-contact");
    assert.equal(review(9.843,angle).status,"check-end-entry");
  }
});
test("same net, opposite layer and sufficient space are excluded",()=>{
  assert.equal(review(11.811,0,"DP"),undefined);
  assert.equal(review(11.811,0,"NC",2),undefined);
  assert.equal(review(8),undefined);
});
import {nativePadReview,padSummary} from "./c3-escape-review.mjs";
test("V4 envelope review uses already rotated dimensions, preserves NC and distinguishes layers",()=>{
  const pad=(num,net,x,layer=1)=>({ref:"J2",num,net,x,y:0,w:10,h:30,layer});
  const review=nativePadReview({parts:[{id:"J2",lcsc:"C165948"}]},
    [pad("1","",0),pad("2","DP",18),pad("3","DP",35),pad("4","GND",36,2)]);
  assert.equal(review.findings.length,1);
  assert.match(padSummary(review,["DP"]),/J2 C165948 1 对 1\/2 为 8 mil/);
  assert.equal(padSummary(undefined),"");
});
test("failed nets take precedence over unrelated smaller gaps in task summary",()=>{
  const row={ref:"U1",nets:["","SDA"],pins:["1","2"],envelopeGapMil:7};
  const other={...row,nets:["GND","ADDR"],pins:["3","4"],envelopeGapMil:9};
  const review={gapMil:10,findings:[row,other]};
  assert.match(padSummary(review,["ADDR"]),/3\/4 为 9 mil/);
  assert.match(padSummary(review),/1\/2 为 7 mil/);
});

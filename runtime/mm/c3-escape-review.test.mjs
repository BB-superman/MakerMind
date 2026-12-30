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

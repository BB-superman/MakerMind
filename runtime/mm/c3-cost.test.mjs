import test from "node:test";
import assert from "node:assert/strict";
import {quoteBom,readTier} from "./c3-cost.mjs";
import {groupedBom} from "./c3-page.mjs";
const row=ref=>[ref,"Test","—","QFN","C123",1,"未知"];
const rows=[["位号"],row("U1"),row("U2")];
const product={"@type":"Product",sku:"C123",mpn:"Test",offers:{priceCurrency:"USD"}};
const tier={componentCode:"C123",startNumber:2,endNumber:10,productPrice:0.1234,deleted:false};
function html(tiers){
  const stream=tiers.map(t=>JSON.stringify(t)).join("\n");
  return '<script type="application/ld+json">'+JSON.stringify(product)+'</script><script>self.__next_f.push('+JSON.stringify([1,stream])+')</script>';
}
test("aggregate quantities, quote only same part and keep incomplete totals unknown",async()=>{
  let calls=0;
  const request=async()=>{calls++;return {ok:true,text:async()=>html([tier])}};
  const {cost,pricedRows}=await quoteBom([...rows,["屏幕","OLED","","","未知",1,"未知"]],request);
  assert.equal(calls,1);
  assert.equal(cost.subtotal,0.2468);
  assert.equal(cost.quotes[0].subtotal,0.2468);
  assert.match(groupedBom(cost),/U1、U2<\/td><td>2<\/td><td>0.1234<\/td><td>0.2468/);
  assert.equal(cost.total,null);
  assert.equal(pricedRows[2].at(-1),"USD 0.1234");
  assert.equal(pricedRows[3].at(-1),"未知");
  assert.equal((await quoteBom(rows,request)).cost.total,0.2468);
});
test("inconsistent footprints for one SKU remain unpriced",async()=>{
  const other=row("U3");
  other[3]="SOT";
  let calls=0;
  const {cost}=await quoteBom([...rows,other],async()=>{calls++});
  assert.equal(calls,0);
  assert.equal(cost.subtotal,null);
  assert.equal(cost.unpriced.length,3);
  assert.match(groupedBom(cost),/封装不一致/);
});
test("no fallback to mismatched identifiers, prices or quantities",()=>{
  assert.throws(()=>readTier(html([tier]),"C123","Other",2));
  assert.throws(()=>readTier(html([tier]),"C123","Test",1));
  assert.throws(()=>readTier(html([tier,{...tier,productPrice:5}]),"C123","Test",2));
  assert.throws(()=>readTier(html([tier]).replace("USD","CNY"),"C123","Test",2));
});
test("offline or rate limited exports have no numeric price",async()=>{
  for(const req of [null,async()=>({ok:false,status:429})]){
    const {cost}=await quoteBom(rows,req);
    assert.equal(cost.subtotal,null);
    assert.equal(cost.total,null);
    assert.equal(cost.unpriced.length,2);
  }
});

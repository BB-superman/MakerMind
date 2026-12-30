import {test} from "node:test";
import assert from "node:assert/strict";
import {bomRows,deliveryRows,verifyBundle} from "./c3-delivery.mjs";
import {quoteBom,stockSummary} from "./c3-cost.mjs";
import {groupedBom} from "./c3-page.mjs";
import {mkdtempSync,writeFileSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";

test("bound passives retain their model, native package and per-board quantity without quotes",async()=>{
  const ids=["R5","R6","R7","R8","R13"];
  const design={parts:ids.map(id=>({id,ic:"0603WAF1002T5E",lcsc:"C25804",value:"10k"}))};
  const rows=bomRows(design,{pcb:{components:ids.map(Designator=>({props:{Designator,FootprintName:"R0603"}}))}});
  assert.deepEqual(rows[1],["R5","0603WAF1002T5E","10k","R0603","C25804",1,"未知"]);
  const {cost}=await quoteBom(rows,null);
  assert.equal(cost.quotes.length,1);
  assert.equal(cost.quotes[0].quantity,5);
  assert.equal(cost.total,null);
  assert.equal(cost.subtotal,null);
  assert.match(groupedBom(cost),/R5、R6、R7、R8、R13<\/td><td>5<\/td><td>未知<\/td><td>未知/);
});

test("custom symbols keep their names and unknown prices",()=>{
  const rows=bomRows({parts:[{id:"J1",symbol:{name:"HDR_4P_I2C"},footprint:{name:"HDR_4P_I2C"}},{id:"SW3",symbol:{name:"SW_PUSH_4P"}}]},
    {pcb:{components:{}}});
  assert.equal(rows[1][1],"HDR_4P_I2C");
  assert.equal(rows[1][3],"HDR_4P_I2C");
  assert.equal(rows[2][1],"SW_PUSH_4P");
  assert.ok(rows.slice(1).every(row=>row.at(-1)==="未知"));
  assert.ok(rows.flat().every(x=>typeof x!=="object"));
});
test("the fully bound board keeps out-of-stock references visible and the external display unknown",()=>{
  const cost=JSON.parse(readFileSync(new URL("../../docs/reports/104-cost.json",import.meta.url)));
  const stock=stockSummary(cost.quotes);
  assert.deepEqual(stock.outOfStock,["C1","C4"]);
  assert.equal(stock.inStock.length,25);
  assert.equal(stock.inStockSubtotal,6.6837);
  assert.equal(cost.quotes.find(q=>q.sku==="C318884").quantity,3);
  assert.equal(cost.quotes.find(q=>q.sku==="C2905435").quantity,1);
  const html=groupedBom({...cost,stock});
  assert.match(html,/缺货 · C1、C4/);
  assert.match(html,/USD 6.6837/);
  const rows=deliveryRows([[],["C1","","","","C2168983"],["外接","","","","未知"]],cost);
  assert.equal(rows[1].at(-1),"页面显示缺货");
  assert.equal(rows[2].at(-1),"待选型");
  assert.equal(cost.total,null);
});
test("package verification identifies changed and missing files",()=>{
  const root=mkdtempSync(join(tmpdir(),"mm-c3-zip-"));
  const sha256=createHash("sha256").update("a").digest("hex");
  writeFileSync(join(root,"manifest.json"),JSON.stringify({files:["good","bad","missing"].map(path=>({path,sha256}))}));
  writeFileSync(join(root,"good"),"a");
  writeFileSync(join(root,"bad"),"b");
  assert.deepEqual(verifyBundle(root),["bad","missing"]);
});

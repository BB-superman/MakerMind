import {test} from "node:test";
import assert from "node:assert/strict";
import {bomRows,verifyBundle} from "./c3-delivery.mjs";
import {mkdtempSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";

test("custom symbols keep their names and unknown prices",()=>{
  const rows=bomRows({parts:[{id:"J1",symbol:{name:"HDR_4P_I2C"}},{id:"SW3",symbol:{name:"SW_PUSH_4P"}}]},
    {pcb:{components:{}}});
  assert.equal(rows[1][1],"HDR_4P_I2C");
  assert.equal(rows[2][1],"SW_PUSH_4P");
  assert.ok(rows.slice(1).every(row=>row.at(-1)==="未知"));
  assert.ok(rows.flat().every(x=>typeof x!=="object"));
});
test("package verification identifies changed and missing files",()=>{
  const root=mkdtempSync(join(tmpdir(),"mm-c3-zip-"));
  const sha256=createHash("sha256").update("a").digest("hex");
  writeFileSync(join(root,"manifest.json"),JSON.stringify({files:["good","bad","missing"].map(path=>({path,sha256}))}));
  writeFileSync(join(root,"good"),"a");
  writeFileSync(join(root,"bad"),"b");
  assert.deepEqual(verifyBundle(root),["bad","missing"]);
});

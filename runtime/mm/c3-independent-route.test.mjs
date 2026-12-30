import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {appendRoute} from "./c3-independent-route.mjs";
test("C3 worker uses independent routing without client fallback",()=>{
  const source=readFileSync(new URL("./route-c3-copy.mjs",import.meta.url),"utf8");
  assert.match(source,/await routeIndependent/);
  assert.doesNotMatch(source,/autoRouting|eda\.js/);
});
test("incomplete copper is discarded and complete segments and vias use native records",t=>{
  const dir=mkdtempSync(join(tmpdir(),"mm-route-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"test.epcb2");
  writeFileSync(file,"");
  const result={complete:true,tracks:[{net:"A",layer:1,width:10,points:[[10,10],[20,20],[20,40]]}],
    vias:[{net:"A",at:[20,40],diameter:24,drill:12}],report:{shorts:[],opens:{A:[]}}};
  assert.throws(()=>appendRoute(file,result),/独立布线未完成/);
  assert.equal(readFileSync(file,"utf8"),"");
  result.report.opens={};
  appendRoute(file,result);
  const rows=readFileSync(file,"utf8").trim().split(/\r?\n/).map(row=>JSON.parse(row.split("||")[0]));
  assert.deepEqual(rows.map(r=>r.type),["LINE","LINE","VIA"]);
  assert.equal(new Set(rows.map(r=>r.ticket)).size,3);
});

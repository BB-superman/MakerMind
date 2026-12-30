import {assessPour} from "../runtime/mm/c3-pour.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
const rows=process.argv.slice(2).map(work=>{
  const r=assessPour(work,JSON.parse(readFileSync(join(work,"pour-review.json"),"utf8")));
  console.log(work,r.fillsVerified,r.reopened.fills.map(f=>f.count),r.spacing,r.netcheck,r.antennaHits);
  if(!r.fillsVerified)process.exitCode=1;
  return r;
});
if(rows.length)writeFileSync("docs/reports/80-c3-pour.json",JSON.stringify(rows,null,2)+"\n");

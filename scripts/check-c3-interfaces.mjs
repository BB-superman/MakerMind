import {simulateInterfaces} from "../runtime/mm/c3-simulation.mjs";
import {resolve,join} from "node:path";
import {mkdtempSync,writeFileSync} from "node:fs";
const results=[];
for(const input of process.argv.slice(2)){
  const out=mkdtempSync(resolve("local-data/interface-check-"));
  const result=await simulateInterfaces(resolve(input),out);
  console.log(out,result.status,result.error,result.cases.map(c=>[c.net,c.assumedBusPf,c.request.time,c.measured?.vout]));
  results.push(result);
  if(result.status!=="partial")process.exitCode=1;
}
if(results.length)writeFileSync(join("docs","reports","77-interface-spice.json"),JSON.stringify(results,null,2)+"\n");

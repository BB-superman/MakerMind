import cli from "../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/cli.js";
import {snapshot} from "../runtime/mm/native-net-snapshot.mjs";
import {placementReview} from "../runtime/mm/c3-placement.mjs";
import {writeFileSync,readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";

export function checkPlacement(dir,bin,inputs=dir){
  const data=snapshot(cli.findCli(bin),join(dir,"C3Climate.eprj3"),cli,true);
  writeFileSync(join(dir,"native-placement.json"),JSON.stringify(data,null,2));
  const read=name=>JSON.parse(readFileSync(join(inputs,name+".json"),"utf8"));
  const report=placementReview(read("design"),read("geometry"),data);
  writeFileSync(join(dir,"placement-review.json"),JSON.stringify(report,null,2));
  return report;
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url))
  console.log(checkPlacement(resolve(process.argv[2]),process.argv[3],process.argv[4]));

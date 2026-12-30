import {reviewCopper} from "../resources/easyeda/skills/makermind-hardware/scripts/copper-review.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
const results=process.argv.slice(2).map(dir=>{
  const read=file=>readFileSync(join(dir,file),"utf8");
  const json=name=>JSON.parse(read(name+".json"));
  const pcb=read("C3Climate.eprj3/pcb/PCB1.epcb2"),review=json("route-review");
  const result=reviewCopper(pcb,json("native-placement"),json("padcheck-review").errors,review.scope.rules.trackGapMil);
  const raw=json("padcheck-review").errors.filter(e=>e.kind==="TRACK_CLEAR");
  const matching=result.conflicts.filter(c=>raw.some(e=>
    [e.a,e.b].sort().join("/")===c.lines.map(l=>"TRK#"+l.id.slice(0,6)).sort().join("/")&&
    Math.abs(e.gap-c.gapMil*0.0254)<1e-6)).length;
  result.matchingPairs=matching;
  if(result.tracks!==review.counts.tracks||matching!==raw.length||matching!==result.conflicts.length)process.exitCode=1;
  console.log(dir,result.tracks,review.counts.tracks,result.intra[0],result.conflicts.map(c=>c.gapMil));
  return {pcb:createHash("sha256").update(pcb).digest("hex"),baseline:review.padErrors,drc:review.drcErrors,...result};
});
if(results.length)writeFileSync("docs/reports/78-copper-review.json",JSON.stringify(results,null,2)+"\n");


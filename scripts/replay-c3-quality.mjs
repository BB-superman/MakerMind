import {createRequire} from "node:module";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {officialScripts} from "../runtime/mm/c3-tools.mjs";
import {scoreNativeC3} from "../runtime/mm/c3-community-score.mjs";
const {readLines}=createRequire(import.meta.url)(join(officialScripts,'lib','eprj3.js'));
const {pcbGeometry,docSplit}=createRequire(import.meta.url)(join(officialScripts,"lib","drc.js"));
const data=[];
for(const folder of process.argv.slice(2)){
 const file=join(folder,"C3Climate.eprj3","pcb","PCB1.epcb2");
 const board=pcbGeometry(file),work=mkdtempSync("local-data/quality-replay-");
 const {records}=docSplit(readLines(file)).find(d=>d.docType==="PCB");
 const refs=new Map(records.filter(r=>r.type==="ATTR"&&r.body.key==="Designator").map(r=>[r.body.parentId,r.body.value]));
 const place=Object.fromEntries(records.filter(r=>r.type==="COMPONENT"&&refs.has(r.id))
   .map(({id,body:b})=>[refs.get(id),[b.x,b.y,b.angle]]));
 const score=await scoreNativeC3(board,work,place,true);
 const {issues,...quality}=score.quality;
 data.push({folder,sha256:createHash("sha256").update(readFileSync(file)).digest("hex"),
  components:Object.keys(place).length,tracks:board.tracks.length,vias:board.vias.length,pours:board.pours.length,
  quality,upstream:{status:score.status,metrics:score.metrics,coverage:score.coverage},productionEligible:false});
 writeFileSync(join(work,"quality.json"),JSON.stringify(score,null,2));
 console.log(folder,quality.metrics,score.status);
}
if(!data.length)throw Error("Expected EDA project directories");
writeFileSync("docs/reports/121-replay.json",JSON.stringify(data,null,2));

import {readFileSync} from "node:fs";
import {join,resolve,basename} from "node:path";
import {boardRevision} from "../runtime/mm/c3-revisions.mjs";
import {exportClimate,verifyBundle} from "../runtime/mm/c3-delivery.mjs";
const online=process.argv.includes("--prices");
import {EasyEdaCliAdapter} from "../runtime/mm/eda.mjs";
import {lookupOnlineParts} from "../runtime/mm/online-parts.mjs";
const eda=online&&process.env.MM_EDA_CLI?new EasyEdaCliAdapter(process.env.MM_EDA_CLI):null;
const history={versions:[]};
for(const [i,path] of process.argv.slice(2).filter(arg=>arg!=="--prices").entries()){
  const root=resolve(path),result=JSON.parse(readFileSync(join(root,"climate.json")));
  const v=boardRevision(history,{id:basename(root),base:history.current,locks:i?["J1","J2"]:[],
    option:{unitKey:!!result.firmware.interfaces.key,side:"right",address:68,displayAddress:60}},result);
  history.versions.push(v);
  history.current=v.id;
  const out=await exportClimate(v,result,resolve("local-data/deliveries"),online,eda?(code,args)=>lookupOnlineParts(eda,code,args):undefined);
  console.log(out);
  if(verifyBundle(out.dir).length)throw Error("Checksum mismatch");
}

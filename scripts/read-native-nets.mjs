import {snapshot} from "./native-net-snapshot.mjs";
import {compareNative} from "../runtime/mm/native-netdiff.mjs";
import cli from "../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/cli.js";
import {writeFileSync,mkdtempSync} from "node:fs";
import {resolve,join} from "node:path";
const dir=mkdtempSync(resolve("local-data/netdiff-"));
console.log(dir);
const bin=cli.findCli(process.argv[3]);
const {sch,pcb,check}=snapshot(bin,resolve(process.argv[2]));
const diff=compareNative(sch,pcb,check);
for(const [key,value] of Object.entries({sch,pcb,check,diff}))
  writeFileSync(join(dir,key+".json"),JSON.stringify(value,null,2));
console.log(diff.nativeState,diff.matchedPins,diff.metadata.length);

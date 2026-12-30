import {checkPlacement} from "../runtime/mm/check-c3-placement.mjs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
export * from "../runtime/mm/check-c3-placement.mjs";
if(resolve(process.argv[1])===fileURLToPath(import.meta.url))
  console.log(checkPlacement(resolve(process.argv[2]),process.argv[3],process.argv[4]));

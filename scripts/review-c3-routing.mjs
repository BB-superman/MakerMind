import {reviewRouting} from "../runtime/mm/review-c3-routing.mjs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
export * from "../runtime/mm/review-c3-routing.mjs";
if(resolve(process.argv[1]||"")===fileURLToPath(import.meta.url))
  console.log(reviewRouting(resolve(process.argv[2]),resolve(process.argv[3]),process.argv[4]));

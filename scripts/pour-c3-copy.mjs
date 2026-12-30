import {pourCopy} from "../runtime/mm/c3-pour.mjs";
import {resolve} from "node:path";
const [src,base,bin]=process.argv.slice(2);
console.log(pourCopy(resolve(src),resolve(base),bin,resolve("local-data")).report);

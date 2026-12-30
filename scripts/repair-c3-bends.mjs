import {repairCandidates} from "../runtime/mm/c3-bend-repair.mjs";
import {resolve} from "node:path";
const [src,base,bin]=process.argv.slice(2);
const runs=repairCandidates(resolve(src),resolve(base),bin,resolve("local-data"),process.argv.includes("--pair")?"pair":process.argv.includes("--fanout")?"fanout":process.argv.includes("--via")?"via":process.argv.includes("--spacing"));
for(const {work,report} of runs)console.log(work,report.after);
if(!runs.length)process.exitCode=2;

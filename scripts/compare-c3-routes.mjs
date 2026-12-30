import {reviewRouting} from "./review-c3-routing.mjs";
import {compareRoutes} from "../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
import {basename,resolve} from "node:path";
const [base,geometry,...dirs]=process.argv.slice(2).map(p=>resolve(p));
if(dirs.length<2)throw Error("Expected placement directory, geometry directory and two or more routed copies");
const entries=dirs.map(work=>({name:basename(work),report:reviewRouting(work,base,geometry)}));
console.log(JSON.stringify({...compareRoutes(entries),measurements:entries.map(e=>e.report.copper.byNet)},null,2));

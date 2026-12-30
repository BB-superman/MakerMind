import {BlockService} from "../runtime/mm/blocks.mjs";
import {buildC3} from "../runtime/mm/c3-board.mjs";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
const service=new BlockService({root:resolve("local-data"),registry:{skillsRoot:resolve("resources/easyeda/skills")}});
const {passives}=JSON.parse(readFileSync(process.argv[2]));
const result=await buildC3(service,{passives:passives.suggestions,catalogControls:process.argv.includes("--catalog-controls")});
console.log(result);
if(!result.verified)process.exitCode=1;

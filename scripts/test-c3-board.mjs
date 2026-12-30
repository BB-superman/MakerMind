import {BlockService} from "../runtime/mm/blocks.mjs";
import {buildC3} from "../runtime/mm/c3-board.mjs";
import {resolve} from "node:path";
const service=new BlockService({root:resolve("local-data"),registry:{skillsRoot:resolve("resources/easyeda/skills")}});
const result=await buildC3(service);
console.log(result);
if(!result.verified)process.exitCode=1;

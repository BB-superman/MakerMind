import {BlockService} from "../runtime/mm/blocks.mjs";
import {buildSensor} from "../runtime/mm/sht30.mjs";
import {resolve} from "node:path";
const service=new BlockService({root:resolve("local-data"),registry:{skillsRoot:resolve("resources/easyeda/skills")}});
console.log(await buildSensor(service,{address:process.argv.includes("--high")?0x45:0x44,pullups:!process.argv.includes("--external")}));

import cli from "../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/cli.js";
import {snapshot as read} from "../runtime/mm/native-net-snapshot.mjs";
export const snapshot=(bin,project)=>read(bin,project,cli);

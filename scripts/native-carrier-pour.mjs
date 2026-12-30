import {mkdtempSync} from "node:fs";
import {resolve} from "node:path";
const [,entry,root,cli]=process.argv;
process.argv=[process.execPath,entry,root,resolve("resources/easyeda/skills/easyeda-eprj3-skill"),
  cli,mkdtempSync(resolve("local-data/native-pour-"))];
await import("../runtime/mm/native-pour-worker.mjs");

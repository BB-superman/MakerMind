import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWithOfficialSkill } from "./case-build-utils.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const source = JSON.parse(
  fs.readFileSync(path.join(here, "m8-climate-case.design.json"), "utf8"),
);
const result = buildWithOfficialSkill({
  root,
  source,
  projectPath: path.resolve(
    process.argv[2] ||
      path.join(root, "local-data", "Tests", "M8-Climate-Case.eprj3"),
  ),
  reportPath: path.resolve(
    process.argv[3] ||
      path.join(root, "local-data", "Tests", "m8-build-report.json"),
  ),
  finalDesignPath: path.resolve(
    process.argv[4] ||
      path.join(root, "local-data", "Tests", "m8-climate-case.full.design.json"),
  ),
});
console.log(JSON.stringify(result));

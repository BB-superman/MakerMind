import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWithOfficialSkill } from "./case-build-utils.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const sourcePath = path.resolve(process.argv[2] || "");
if (!process.argv[2] || !fs.existsSync(sourcePath)) {
  throw Error("usage: node build-design-case.mjs <design.json> <project.eprj3> <report.json> <resolved-design.json>");
}
const projectPath = path.resolve(process.argv[3] || "");
const reportPath = path.resolve(process.argv[4] || "");
const finalDesignPath = path.resolve(process.argv[5] || "");
if (!process.argv[3] || !process.argv[4] || !process.argv[5]) {
  throw Error("project, report and resolved design paths are required");
}
const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
console.log(
  JSON.stringify(
    buildWithOfficialSkill({
      root,
      source,
      projectPath,
      reportPath,
      finalDesignPath,
    }),
  ),
);

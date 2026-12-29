import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalSchematic } from "../../runtime/mm/wish.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const skill = path.join(
  root,
  "resources",
  "easyeda",
  "skills",
  "easyeda-eprj3-skill",
  "scripts",
  "build.js",
);
const sourcePath = path.join(here, "m8-climate-case.design.json");
const projectPath = path.resolve(
  process.argv[2] || path.join(root, "local-data", "Tests", "M8-Climate-Case.eprj3"),
);
const reportPath = path.resolve(
  process.argv[3] || path.join(root, "local-data", "Tests", "m8-build-report.json"),
);
const finalDesignPath = path.resolve(
  process.argv[4] || path.join(root, "local-data", "Tests", "m8-climate-case.full.design.json"),
);

const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
const initialPlace = {};
let cursorY = 650;
for (const block of source.blocks || []) {
  const rows = Math.ceil(block.parts.length / 4);
  block.parts.forEach((ref, index) => {
    initialPlace[ref] = [
      160 + (index % 4) * 230,
      cursorY - Math.floor(index / 4) * 220,
      0,
    ];
  });
  cursorY -= rows * 220 + 40;
}
const skeleton = {
  ...source,
  sch: { place: initialPlace },
};
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "makermind-m8-case-"));
const skeletonPath = path.join(scratch, "skeleton.json");
fs.writeFileSync(skeletonPath, JSON.stringify(skeleton, null, 2), "utf8");
try {
  const geometry = JSON.parse(
    execFileSync(
      process.execPath,
      [skill, "--design", skeletonPath, "--dir", path.join(scratch, "geometry"), "--geometry"],
      { cwd: root, encoding: "utf8" },
    ),
  );
  const design = {
    ...source,
    sch: canonicalSchematic(source, geometry),
  };
  fs.mkdirSync(path.dirname(finalDesignPath), { recursive: true });
  fs.writeFileSync(finalDesignPath, JSON.stringify(design, null, 2), "utf8");
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

fs.rmSync(projectPath, { recursive: true, force: true });
fs.rmSync(reportPath, { force: true });
execFileSync(
  process.execPath,
  [
    skill,
    "--design",
    finalDesignPath,
    "--dir",
    projectPath,
    "--report",
    reportPath,
    "--quiet",
  ],
  { cwd: root, stdio: "inherit" },
);

const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
console.log(
  JSON.stringify({
    projectPath,
    reportPath,
    designPath: finalDesignPath,
    parts: source.parts.length,
    pcbMode: report.pcb?.mode || source.pcb?.mode || "",
    gates: {
      validate: (report.validate?.errors?.length || 0) === 0,
      erc: (report.erc?.errors?.length || 0) === 0,
      netcheck: report.netcheck?.match === true,
    },
  }),
);

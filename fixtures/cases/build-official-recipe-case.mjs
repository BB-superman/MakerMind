import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWithOfficialSkill } from "./case-build-utils.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const recipeName = process.argv[2] || "rc-lowpass";
const paramSet = process.argv[3] || "r=1k,c=100nF";
const projectPath = path.resolve(
  process.argv[4] ||
    path.join(root, "local-data", "Cases", "M9-Official-RC-Lowpass.eprj3"),
);
const reportPath = path.resolve(
  process.argv[5] ||
    path.join(root, "local-data", "Cases", "M9-Official-RC-Lowpass.report.json"),
);
const finalDesignPath = path.resolve(
  process.argv[6] ||
    path.join(root, "local-data", "Cases", "M9-Official-RC-Lowpass.design.json"),
);
const recipeScript = path.join(
  root,
  "resources",
  "easyeda",
  "skills",
  "easyeda-eprj3-skill",
  "scripts",
  "recipe.js",
);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "makermind-recipe-case-"));
try {
  const seedPath = path.join(scratch, "seed.json");
  const resolvedPath = path.join(scratch, "recipe-resolved.json");
  fs.writeFileSync(
    seedPath,
    JSON.stringify(
      {
        name: `M9-Official-${recipeName}`,
        board: { width: 2400, height: 1600, layers: 2 },
        sheet: { schematic: "Schematic1", name: "P1" },
        powers: {},
        blocks: [],
        parts: [],
      },
      null,
      2,
    ),
    "utf8",
  );
  execFileSync(
    process.execPath,
    [
      recipeScript,
      "apply",
      recipeName,
      "--to",
      seedPath,
      "--out",
      resolvedPath,
      "--set",
      paramSet,
      "--json",
    ],
    { cwd: root, encoding: "utf8" },
  );
  const resolved = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
  resolved.name = `M9-Official-${recipeName}`;
  resolved.board = { width: 2400, height: 1600, layers: 2 };
  resolved.sheet = { schematic: "Schematic1", name: "P1" };
  const parts = resolved.parts.map((part) => part.id);
  const place = {};
  const x = 350;
  const spacing = parts.length > 1 ? (1750 / (parts.length - 1)) : 0;
  parts.forEach((ref, index) => {
    place[ref] = [Math.round(x + spacing * index), 800, 0];
  });
  resolved.pcb = {
    mode: "placed-only",
    place,
    tracks: [],
    vias: [],
  };
  const result = buildWithOfficialSkill({
    root,
    source: resolved,
    projectPath,
    reportPath,
    finalDesignPath,
  });
  console.log(
    JSON.stringify({
      ...result,
      recipe: recipeName,
      paramSet,
      nets: [
        ...new Set(
          resolved.parts.flatMap((part) => Object.values(part.pins || {})),
        ),
      ].sort(),
    }),
  );
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

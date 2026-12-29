import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BlockRegistry } from "../runtime/mm/blocks.mjs";
import { SimulationService } from "../runtime/mm/simulation.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outputFlag = process.argv.indexOf("--output");
const output =
  outputFlag >= 0 && process.argv[outputFlag + 1]
    ? path.resolve(process.argv[outputFlag + 1])
    : path.join(root, "local-data", "Cases");
fs.mkdirSync(output, { recursive: true });
const node = process.execPath;
const builder = (name) => path.join(root, "fixtures", "cases", name);

const builds = [
  {
    name: "无主控分压器",
    args: [
      builder("build-design-case.mjs"),
      path.join(root, "fixtures", "cases", "m9-passive-divider.design.json"),
      path.join(output, "M9-Passive-Divider.eprj3"),
      path.join(output, "M9-Passive-Divider.report.json"),
      path.join(output, "M9-Passive-Divider.resolved.json"),
    ],
  },
  {
    name: "官方 rc-lowpass recipe",
    args: [
      builder("build-official-recipe-case.mjs"),
      "rc-lowpass",
      "r=1k,c=100nF",
      path.join(output, "M9-Official-RC-Lowpass.eprj3"),
      path.join(output, "M9-Official-RC-Lowpass.report.json"),
      path.join(output, "M9-Official-RC-Lowpass.design.json"),
    ],
  },
  {
    name: "温湿度计跨专业案例",
    args: [
      builder("build-m8-climate-case.mjs"),
      path.join(output, "M9-Climate-Case.eprj3"),
      path.join(output, "M9-Climate-Case.report.json"),
      path.join(output, "M9-Climate-Case.design.json"),
    ],
  },
];

for (const item of builds) {
  console.log(`\n=== ${item.name} ===`);
  execFileSync(node, item.args, { cwd: root, stdio: "inherit" });
}

const simulations = new SimulationService({
  directory: path.join(output, ".demo-simulation"),
});
await simulations.init();
const divider = await simulations.run({
  analysis: "divider-dc",
  vin: "10",
  r1: "10k",
  r2: "20k",
});
const cutoff = 1 / (2 * Math.PI * 1000 * 100e-9);
const rc = await simulations.run({
  analysis: "rc-lowpass-ac",
  r: "1k",
  c: "100n",
  frequency: `${cutoff}Hz`,
});
const blocks = new BlockRegistry({
  directory: path.join(output, ".demo-blocks"),
  skillsRoot: path.join(root, "resources", "easyeda", "skills"),
});
const recipe = (await blocks.list()).find(
  (item) => item.id === "easyeda-eprj3-skill.rc-lowpass",
);

console.log("\n=== 复现摘要 ===");
console.log(JSON.stringify({
  output,
  passiveDivider: {
    project: path.join(output, "M9-Passive-Divider.eprj3"),
    simulation: {
      status: divider.status,
      measured: divider.measured,
      hand: divider.handCalculation,
    },
  },
  officialRecipe: {
    project: path.join(output, "M9-Official-RC-Lowpass.eprj3"),
    recipe: recipe && {
      id: recipe.id,
      version: recipe.version,
      license: recipe.source.license,
      sha256: recipe.source.sha256,
    },
    simulation: {
      status: rc.status,
      measured: rc.measured,
      hand: rc.handCalculation,
    },
  },
  climate: {
    project: path.join(output, "M9-Climate-Case.eprj3"),
    note: "跨专业外壳与固件验证由 MakerMind 检查台“协同”页签或 verify-m9-cases.mjs 执行。",
  },
}, null, 2));

console.log(
  "\n在 MakerMind 中扫描上述输出目录即可逐个打开真实 .eprj3 工程；原工程保持不变。",
);

if (
  divider.status !== "passed" ||
  rc.status !== "passed" ||
  recipe?.source.license !== "MIT"
) {
  process.exitCode = 1;
}

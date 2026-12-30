import "./hardware-stage.mjs";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const root="resources/easyeda/skills/makermind-hardware/scripts/";
const sections=["placement","routing","process"];
const modules=["evaluator-v2",...sections.map(s=>"measure-"+s)];
const tests=[...modules,"board-evaluation"].map(x=>"runtime/mm/"+x+".test.mjs");
const inputs=[...modules.map(m=>root+m+".mjs"),...tests,"runtime/mm/board-evaluation.mjs",
 "runtime/mm/copper-check.py","runtime/mm/measure-copper.py","runtime/mm/measure-copper.test.py",root+"copper-review.mjs"];
const digest=file=>createHash("sha256").update(readFileSync(file,"utf8").replaceAll("\r\n","\n")).digest("hex");
function run(bin,args){
 const r=spawnSync(bin,args,{encoding:"utf8",windowsHide:true,timeout:120000});
 if(r.status!==0)throw Error(r.error?.message||r.stdout+r.stderr);
 return r.stdout+r.stderr;
}
const python=join(process.env.LOCALAPPDATA??"","Programs","Python","Python313","python.exe");
const py=run(process.env.MAKERMIND_PYTHON??(existsSync(python)?python:"python"),["-I","-X","utf8","runtime/mm/measure-copper.test.py","-v"]);
const tap=run(process.execPath,["--test","--test-reporter=tap",...tests]);
assert(/^# skipped 0$/m.test(tap)&&/^# todo 0$/m.test(tap));
const passed=[...tap.matchAll(/^ok \d+ - (.+)$/gm)].map(m=>m[1].trim());
const geometry=[...py.matchAll(/^(test_\w+) .*?\.\.\. ok$/gm)].map(m=>m[1]);
assert(geometry.length>=9&&passed.length>=49);
const cases=["normal","violation","boundary","missing","gaming"];
const matrix=sections.flatMap(k=>JSON.parse(readFileSync("docs/reports/h4-"+k+".json")).map(r=>({...r,section:k})));
const integrated=[
 ["实铜连通与地岛","test_contact","test_wrong_anchor_and_float","test_minimum_copper_spacing","test_missing_fill","test_two_polygons_are_not_connectivity"],
 ["狭颈与参考覆盖","test_contact","test_short_and_reference_gap","test_neck","test_incomplete_evidence","test_short_and_reference_gap"],
 ["净距、禁止区域与钻孔","test_contact","test_copper_exclusions","test_minimum_copper_spacing","test_incomplete_evidence","test_copper_exclusions"],
 ["四阶段资格与输入一致性","stage-specific measurements with no manufacturing assertion","frozen geometry, identity, design rules and revision","plane obligation moves from pending before fill to full connectivity after fill","final requires separate same-revision complete evidence for each check","candidate cannot substitute a plane trace or a changed baseline"]
];
for(const [rule,...values] of integrated)matrix.push({section:"integration",rule,...Object.fromEntries(cases.map((k,i)=>[k,values[i]]))});
for(const row of matrix)for(const key of cases)assert(passed.includes(row[key])||geometry.includes(row[key]),row.rule+" "+key+" "+row[key]);
const result={scope:"离线合成测试；五类场景按规则组登记，复用例子不重复计分。未执行原生工程。",inputs:Object.fromEntries(inputs.map(f=>[f,digest(f)])),passed,geometry,matrix};
writeFileSync("docs/reports/h4-results.json",JSON.stringify(result,null,2)+"\n");
console.log({node:passed.length,python:geometry.length,groups:matrix.length});


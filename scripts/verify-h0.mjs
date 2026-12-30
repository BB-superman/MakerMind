import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {gzipSync,gunzipSync} from "node:zlib";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const file="docs/reports/h0-baseline.json",commit="ae9498886f37095b1a90bbd4b9944ce38aa4ca4a";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const hash=p=>sha(readFileSync(p));
const skill="resources/easyeda/skills/makermind-hardware";
const paths=git("ls-files",skill,"runtime/mm","benchmarks/hardware/boards.jsonl","docs/reports/121-replay.json","scripts/preview-c3-ground.mjs","scripts/replay-c3-quality.mjs")
.split("\n").filter(p=>!p.startsWith("runtime/")||/^runtime\/mm\/(c3-.*|carrier|placement|layout-score|wish|native-netdiff|review-c3-routing|copper-check)\.(mjs|py)$/.test(p)&&!p.includes(".test."));
const upstream=process.env.MAKERMIND_LAYOUT_SKILL||join(process.env.LOCALAPPDATA,"MakerMind/tools/lceda-layout-skill-624599a7");
const toolFiles=readdirSync(upstream,{recursive:true}).filter(p=>/\.(py|yaml)$/.test(p)).sort();
const source=Object.fromEntries(paths.map(p=>[p,hash(p)]));
const tools=Object.fromEntries(toolFiles.map(p=>[p.replaceAll("\\","/"),hash(join(upstream,p))]));
const dir="local-data/h0-0140";
const freeze=process.argv.includes("--freeze");
if(freeze){
 assert(!existsSync(file));
 assert(!git("diff","--name-only",commit,"--",...paths));
 mkdirSync(dir,{recursive:true});
}
const boards=JSON.parse(readFileSync("docs/reports/121-replay.json")).map(({folder,sha256,quality})=>{
 const backup=join(dir,sha256+".gz");
 const pcb=join(folder,"C3Climate.eprj3/pcb/PCB1.epcb2");
 if(freeze&&!existsSync(backup)){
   assert.equal(hash(pcb),sha256);
   writeFileSync(backup,gzipSync(readFileSync(pcb)),{flag:"wx"});
 }
 assert.equal(sha(gunzipSync(readFileSync(backup))),sha256);
 return {folder,sha256,metrics:quality.metrics,blockers:quality.blockers};
});
const local={commit,skill:"0.14.0",source,tools,boards};
if(freeze){
 const cli=execFileSync("powershell.exe",["-NoProfile","-Command","(Get-Item (Get-Command lceda-pro.exe).Source).VersionInfo.ProductVersion"],{encoding:"utf8"}).trim();
 const python=execFileSync(join(process.env.LOCALAPPDATA,"Programs/Python/Python313/python.exe"),["-I","-c","import sys, shapely;print(sys.version.split()[0],shapely.__version__)"],{encoding:"utf8"}).trim();
 writeFileSync(file,JSON.stringify({...local,environment:{cli,pythonShapely:python,node:process.version},external:JSON.parse(readFileSync("docs/reports/120-layout.json")).commit,modelUsage:null,elapsedGenerationMs:null,humanInterventions:null},null,2)+"\n",{flag:"wx"});
}
const {environment,external,modelUsage,elapsedGenerationMs,humanInterventions,...expected}=JSON.parse(readFileSync(file));
assert.deepEqual(local,expected);
console.log(environment,paths.length,toolFiles.length,boards.length);

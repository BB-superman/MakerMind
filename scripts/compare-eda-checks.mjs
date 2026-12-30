import {spawnSync} from "node:child_process";
import {mkdtempSync,mkdirSync,readdirSync,copyFileSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
const [base,...more]=process.argv.slice(2);
if(!base)throw Error("Provide ThermoCarrier V2 and additional EPRJ3 directories");
const root=mkdtempSync(join(tmpdir(),"mm-skill-matrix-"));
function run(tool,project){
 const r=spawnSync(process.execPath,[resolve("resources/easyeda/skills/easyeda-eprj3-skill/scripts",tool+".js"),"--dir",project,"--json"],{encoding:"utf8",timeout:20000,maxBuffer:8000000});
 try{return JSON.parse(r.stdout)}catch{return null}
}
function evaluate(name,project){
 const [erc,net,drc,pad]=["erc","netcheck","drc","padcheck"].map(t=>run(t,project));
 console.log(JSON.stringify({name,erc:erc?.errors?.length??null,match:net?.match??null,drc:drc?.errors??null,
 codes:[...new Set(drc?.findings?.map(x=>x.code))],pads:pad?.counts?.pads??null,padErrors:pad?.errors?.length??null,padCodes:Object.keys(pad?.summary??{})}));
}
try{
 evaluate("V2",base);
 more.forEach((dir,i)=>evaluate("other"+i,dir));
 const test=join(root,"copy.eprj3");
 function copy(src,dst){mkdirSync(dst);for(const item of readdirSync(src,{withFileTypes:true})){const a=join(src,item.name),b=join(dst,item.name);if(item.isDirectory())copy(a,b);else if(item.isFile())copyFileSync(a,b)}} copy(base,test);
 const pcb=join(test,"pcb","PCB1.epcb2");
 const raw=readFileSync(pcb,"utf8");
 const segment=raw.split(/\r?\n/).find(l=>l.startsWith('{"type":"LINE"')&&l.includes('"startX":250,"startY":220,"endX":250,"endY":520'));
 if(!segment)throw Error("Missing V2 rail");
 const cases={
  open:raw.replace(segment,""),
  short:raw.replace(segment,segment.replace('"endX":250,"endY":520','"endX":350,"endY":520')),
  thin:raw.replace(segment,segment.replace('"width":20','"width":2')),
  overlap:raw.replace('"x":400,"y":520,"angle":0','"x":400,"y":220,"angle":0')
 };
 for(const [name,data] of Object.entries(cases)){
   if(data===raw)throw Error(name+" injection failed");
   writeFileSync(pcb,data);
   evaluate(name,test);
 }
}finally{rmSync(root,{recursive:true,force:true})}


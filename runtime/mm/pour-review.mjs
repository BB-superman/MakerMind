import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

export function savedGround(text,id){
  let border=false,faces=0;
  for(const line of text.split(/\r?\n/)){
    if(!line.includes('"POUR'))continue;
    const [head,body]=line.split("||");
    if(!body)continue;
    const row=JSON.parse(head);
    if(!["POUR","POURED"].includes(row.type))continue;
    const data=JSON.parse(body.replace(/\|$/,""));
    if(row.type==="POUR"&&row.id===id&&data.netName==="GND"&&data.layerId===1)border=true;
    if(row.type==="POURED"&&row.id===JSON.stringify(["POURED",id])){
      faces+=data.pourFill.filter(item=>item.fill===true&&item.path?.some(p=>p.length>=7)).length;
    }
  }
  return {border,faces,persisted:border&&faces>0};
}

export function reviewPour(work,scripts){
  const read=name=>JSON.parse(readFileSync(join(work,name),"utf8"));
  const project=join(work,"candidate.eprj3");
  const native=read("native.json"),drc=read("native-drc.json");
  const fill=savedGround(readFileSync(join(project,"pcb","PCB1.epcb2"),"utf8"),native.id);
  function check(tool){
    const path=scripts?join(scripts,tool+'.js'):fileURLToPath(new URL("../../resources/easyeda/skills/easyeda-eprj3-skill/scripts/"+tool+".js",import.meta.url));
    const proc=spawnSync(process.execPath,[path,"--dir",project,"--json"],{encoding:"utf8",windowsHide:true});
    if(!proc.stdout)throw Error(proc.stderr||tool);
    return JSON.parse(proc.stdout);
  }
  const local=check("drc"),net=check("netcheck"),pads=check("padcheck");
  const diff=existsSync(join(work,"after-sync.json"))?read("after-sync.json"):null;
  const aligned=!!diff&&diff.matchedPins===pads.counts.pads && diff.matchedPins>0 &&
    !diff.parts.length&&!diff.pins.length&&diff.metadata.every(m=>m.key==="PCB Layer"&&m.from==="Default"&&m.to==="TopLayer");
  return {fill,aligned,before:native.before,after:drc,local,net,pads,
    verified:!!(aligned&&native.filled&&fill.persisted&&drc.state==="passed"&&drc.totalCount===0&&
      local.errors===0&&net.match&&pads.errors.length===0),productionEligible:false};
}

import {createHash} from "node:crypto";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {c3MmInput} from "./c3-mm-adapter.mjs";

export function savedFills(text,preview){
  if(!preview?.fillsVerified||preview.candidate!==createHash("sha256").update(text).digest("hex"))
    throw Error("铺铜回读缺失或工程已变更");
  const values={};
  for(const line of text.split(/\r?\n/)){
    if(!line.startsWith('{"type":"POURED"'))continue;
    const [head,body]=line.split("||");
    const [tag,id]=JSON.parse(JSON.parse(head).id);
    const fill=preview.reopened.fills.find(p=>p.parent===id);
    if(tag!=="POURED"||!fill||values[fill.layer])throw Error("填充对象与重开记录不一致");
    values[fill.layer]=JSON.parse(body.replace(/\|$/,"")).pourFill;
    if(values[fill.layer].length!==fill.count)throw Error("填充数量不一致");
  }
  if(!values[1]?.length||!values[2]?.length)throw Error("缺少双面实铜");
  return values;
}

export function checkSavedCopper({design,geometry,placement,preview,text,native}){
  try{
    const {board,rules,limitations}=c3MmInput(design,geometry,placement);
    if(limitations.length)throw Error("焊盘形状或孔径待确认");
    const fills=savedFills(text,preview);
    const mm=x=>x*.0254;
    board.tracks=native.tracks.filter(t=>[1,2].includes(t.layer)&&t.net).map(t=>({
      net:t.net,layer:t.layer,width:mm(t.width),x1:mm(t.x1),x2:mm(t.x2),y1:mm(t.y1),y2:mm(t.y2)
    }));
    board.vias=native.vias.map(v=>({net:v.net,x:mm(v.x),y:mm(v.y),diameter:mm(v.width),drill:mm(v.hole)}));
    if(board.tracks.some(t=>t.net==="GND"||t.width<rules.minWidth)||board.vias.some(v=>
      v.drill<rules.minDrill||(v.diameter-v.drill)/2<rules.minAnnular))throw Error("回读不符合地网、线宽或孔环限制");
    const installed=join(process.env.LOCALAPPDATA??"","Programs","Python","Python313","python.exe");
    const python=process.env.MAKERMIND_PYTHON||(existsSync(installed)?installed:"python");
    const script=fileURLToPath(new URL("./c3-saved-copper.py",import.meta.url));
    const result=spawnSync(python,["-I","-X","utf8",script],{input:JSON.stringify({board,rules,fills}),
      windowsHide:true,timeout:30000,encoding:"utf8",maxBuffer:16*1024*1024});
    if(result.status!==0)throw Error(result.error?.message||result.stderr.trim().split("\n").at(-1));
    const measured=JSON.parse(result.stdout);
    const anchor=rules.planes.GND.anchor;
    const ground=measured.groups.GND;
    const verified=!measured.issues.length&&ground.length===1&&ground[0].includes(anchor)&&
      ground[0].length===board.pads.filter(p=>p.net==="GND").length&&
      measured.coverage.length===2&&measured.coverage.every(c=>c.area>0);
    return {verified,anchor,measured,digest:preview.candidate,productionEligible:false};
  }catch(error){
    return {verified:false,reason:error.message,productionEligible:false};
  }
}

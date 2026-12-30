import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {homedir} from "node:os";

const mm=v=>Number((v*0.0254).toFixed(6));
const xy=([x,y])=>({x_mm:mm(x),y_mm:mm(y)});
export function scoreInput(design,geometry){
  const {place,tracks=[],vias=[]}=design.pcb;
  const lines=[];
  for(const {net,layer,width,points} of tracks){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1];
      lines.push({id:"L"+lines.length,net,layer_id:layer,width_mm:mm(width),
        start_mm:a.map(mm),end_mm:b.map(mm),length_mm:mm(Math.hypot(dx,dy)),angle_deg:(Math.atan2(dy,dx)*180/Math.PI+180)%180});
    }
  }
  return {source_file:design.name,lines,
    components:geometry.footprints.map(f=>({id:f.ref,designator:f.ref,layer_id:1,...xy(place[f.ref])})),
    pads:geometry.footprints.flatMap(f=>f.pads.map(p=>({
      id:f.ref+"."+p.num,designator:f.ref,pad_num:p.num,net:p.net,layer_id:p.layer,
      pad_type:p.hole?"TH":"SMD",pad_shape:p.shape,angle_deg:p.angle,
      width_mm:mm(p.width),height_mm:mm(p.height),...xy(p.boardAt)}))),
    vias:vias.map((v,i)=>({id:"V"+i,net:v.net,...xy(v.at),hole_mm:mm(v.drill),diameter_mm:mm(v.diameter)}))};
}

export async function checkCopper(board,python,signal){
  try{
    const script=fileURLToPath(new URL("./copper-check.py",import.meta.url));
    const {stdout}=await promisify(execFile)(python,["-I","-X","utf8",script,board],{windowsHide:true,timeout:15000,signal});
    const data=JSON.parse(stdout);
    const open=Object.keys(data.opens).length,short=data.shorts.length;
    return {...data,status:open||short?"failed":"checked",summary:open+" 个断网 / "+short+" 处异网接触（未计铺铜）"};
  }catch(e){
    if(signal?.aborted)throw e;
    return {status:"unavailable",summary:"几何预检不可用",reason:e.message};
  }
}

export async function scoreLayout(design,geometry,dir,signal){
  const root=process.env.MAKERMIND_LAYOUT_SKILL || join(process.env.LOCALAPPDATA||homedir(),"MakerMind","tools","lceda-layout-skill-624599a7");
  const script=join(root,"tools","route_score.py");
  const installed=join(process.env.LOCALAPPDATA||homedir(),"Programs","Python","Python313","python.exe");
  const python=process.env.MAKERMIND_PYTHON || (existsSync(installed)?installed:"python");
  const board=join(dir,"layout-board.json"),out=join(dir,"layout-score.json");
  let copper;
  try{
    const input=scoreInput(design,geometry);
    if(!input.lines.length)return {status:"unrouted"};
    writeFileSync(board,JSON.stringify(input));
    if(design.name==="ThermoCarrier"){
      copper=await checkCopper(board,python,signal);
      writeFileSync(join(dir,"copper-check.json"),JSON.stringify(copper,null,2));
    }
    if(!existsSync(script))return {copper,status:"unavailable",reason:"未安装 lceda-layout-skill"};
    await promisify(execFile)(python,["-I","-X","utf8",script,"--board",board,"--rules",join(root,"rules","lceda-rules.yaml"),"--output",out],
      {windowsHide:true,timeout:30000,signal});
    const audit=JSON.parse(readFileSync(out,"utf8"));
    return {copper,status:"scored",tool:"lceda-layout-skill",metrics:audit.metrics,cost:audit.cost_score.total,coverage:audit.coverage,report:out};
  }catch(e){
    if(signal?.aborted)throw e;
    return {copper,status:"unavailable",reason:e.message};
  }
}

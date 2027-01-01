import {clearanceObstacles,obstacleGap} from "./repair-bends.mjs";

const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
const round=n=>+n.toFixed(4);
const touches=(line,pt)=>[line.a,line.b].some(p=>distance(p,pt)<0.001);
const length=lines=>lines.reduce((n,t)=>n+distance(t.a,t.b),0);

function records(rows){
  let pcb=false;
  const result=[];
  rows.forEach((row,index)=>{
    if(!/^\{"type":"(DOCHEAD|LINE|VIA|ARC)"/.test(row))return;
    const [head,body]=row.trimEnd().split("||");
    if(!body||body==="|")return;
    const {type,id}=JSON.parse(head),p=JSON.parse(body.replace(/\|$/,""));
    if(type==="DOCHEAD"){pcb=p.docType==="PCB";return}
    if(!pcb||!p.netName)return;
    if(type==="ARC")throw Error("有圆弧，需要单独检查");
    const via=type==="VIA",a=via?[p.centerX,p.centerY]:[p.startX,p.startY];
    result.push({index,head,p,id,net:p.netName,a,b:via?a:[p.endX,p.endY],
      layer:via?12:p.layerId,width:via?p.viaDiameter:p.width});
  });
  return result;
}

// Two SMD resistors on the right of the controller. Slide the incoming DP
// via along a 45-degree ray from its pad and translate its bottom elbow.
// The connector fanout is fixed. Only reuse existing line/via records.
export function usbEscape(text,geo,limit=10){
  const skip=reason=>({text,reason,edits:[]});
  if(geo.pours.length||geo.outlinePts?.length!==4)return skip("需要铺铜前矩形板");
  const rows=text.split(/(?<=\n)/),all=records(rows);
  const lines=net=>all.filter(t=>t.net===net&&t.layer!==12);
  const vias=net=>all.filter(t=>t.net===net&&t.layer===12);
  const dm=lines("USB_DM"),dp=lines("USB_DP"),drop=vias("USB_DP");
  if(dm.length<2||dp.length<4||drop.length!==2||vias("USB_DM").length)return skip("非双过孔正线拓扑");
  const pads=net=>geo.pads.filter(p=>p.net===net&&p.layer===1).sort((a,b)=>a.x-b.x);
  const anchor=p=>lines(p.net).filter(t=>t.layer===1).flatMap(t=>[t.a,t.b]).find(q=>distance(q,[p.x,p.y])<0.01);
  if([dm,dp].some(ts=>pads(ts[0].net).length!==2||ts.some(t=>t.width!==ts[0].width)))return skip("非等宽双端");
  const [a,b]=pads("USB_DM").map(anchor),[c,d]=pads("USB_DP").map(anchor);
  const pad=pads("DP").find(p=>p.ref===pads("USB_DP")[1].ref),end=pad&&anchor(pad);
  if(!a||!b||!c||!d||!end||d[1]<=c[1]||b[1]<=a[1])return skip("不支持此出线方向");
  const lower=lines("DP").filter(t=>t.layer===2);
  const top=lines("DP").filter(t=>t.layer===1);
  const via=vias("DP").find(v=>distance(v.a,end)<80);
  const start=vias("DP").find(v=>v!==via)?.a;
  if(!via||!start||lower.length!==2||vias("DP").length!==2)return skip("不支持此换层拓扑");
  const stubs=top.filter(t=>touches(t,end)||touches(t,via.a));
  if(stubs.length!==2||![stubs,lower].every(([l,r])=>touches(l,r.a)||touches(l,r.b))||
     !lower.some(l=>touches(l,start))||!lower.some(l=>touches(l,via.a))||
     !stubs.some(l=>touches(l,end))||!stubs.some(l=>touches(l,via.a)))return skip("不支持此分支");
  const old=[...dp,...dm,...stubs,...lower,via,...drop];
  if(old.some(t=>t.p.locked||t.p.groupId||(t.layer===12&&t.p.viaType!=="NORMAL"))||
    [...stubs,...lower].some(t=>t.width!==lower[0].width))return skip("受保护或变宽的走线");
  const fixed=[...clearanceObstacles(geo).filter(o=>o.edges),...all.filter(t=>!old.includes(t))];
  const board=geo.outline;
  function valid(trial,extra=[]){
    for(const l of trial){
      const margin=l.width/2+limit;
      if(l.layer!==12&&distance(l.a,l.b)<1)return false;
      if([l.a,l.b].some(([x,y])=>Math.min(x-board.x1,board.x2-x,y-board.y1,board.y2-y)<margin))return false;
      for(const obstacles of [fixed,extra])for(const o of obstacles){
        if((l.net===o.net&&!(l.layer===12&&o.edges))||l.layer!==12&&o.layer!==12&&l.layer!==o.layer)continue;
        if(obstacleGap(l,o)<limit-1e-6)return false;
      }
    }
    return true;
  }
  const path=(ts,...pts)=>pts.slice(1).map((b,i)=>({...ts[i],a:pts[i],b,layer:ts[0].layer}));
  const negative=path(dm,a,[round(b[0]-b[1]+a[1]),a[1]],b);
  if(negative[0].b[0]<=a[0]||!valid(negative))return skip("负线无法平移");
  let best,attempts=0;
  const positive=dp.map(t=>({...t,layer:1}));
  for(let step=1;step<=80;step++){
    const v=[round(end[0]-step),round(end[1]-step)];
    const elbow=[v[0],round(start[1]+v[0]-start[0])];
    if(v[0]<=start[0]||elbow[1]>=v[1]||distance(v,via.a)>80)continue;
    const moved=[{...via,a:v,b:v},...path(stubs,v,end),...path(lower,start,elbow,v)];
    if(!valid(moved,negative))continue;
    const barriers=[...moved,...negative];
    for(let x=Math.ceil(c[0]+1);x<d[0]-1;x++){
      const tail=[x,round(d[1]-d[0]+x)];
      if(tail[1]<=c[1]||!valid(path(positive,tail,d),barriers))continue;
      for(let dx=1;dx<x-c[0];dx++){
        const turn=[round(c[0]+dx),c[1]],mid=[x,round(c[1]+x-turn[0])];
        if(mid[1]>=tail[1])continue;
        const trial=path(positive,c,turn,mid,tail,d);
        attempts++;
        const next=[...trial,...barriers],mil=length(next);
        if(mil>=(best?.mil??length(old))-1e-6||!valid(trial,barriers))continue;
        best={mil,next,v};
      }
    }
  }
  if(!best)return skip("没有满足原间距且缩短铜长的三网方案");
  // Search one bottom-layer corridor with two 45-degree shoulders. Minimize
  // the worst resistor-separated mismatch, never the cancelling total.
  const controllerDelta=Math.abs(length(best.next.filter(t=>t.net==="USB_DP"))-length(negative));
  const connectorDelta=next=>Math.abs(length(next.filter(t=>t.net==="DP"))+
    length(top.filter(t=>!stubs.includes(t)))-length(lines("DN")));
  const worst=next=>Math.max(controllerDelta,connectorDelta(next));
  const keep=best.next.filter(t=>t.layer!==2),v=best.v;
  const lowerRows=[...lower,{...stubs[1],layer:2}];
  for(let offset=1;offset<=Math.min(160,(v[1]-start[1]-(v[0]-start[0]))/2-1);offset++){
    const x=round(v[0]+offset);
    const lane=path(lowerRows,start,[x,round(start[1]+x-start[0])],[x,round(v[1]-offset)],v);
    const next=[...keep,...lane],mil=length(next);
    if(mil>=length(old)||worst(next)>=worst(best.next)-1e-6||!valid(lane,keep))continue;
    best={next,v,mil};
  }
  if(worst(best.next)>=Math.max(Math.abs(length(lines("DN"))-length(lines("DP"))),
      Math.abs(length(dp)-length(dm))))return skip("分段差值没有改善");
  const ids=old.map(t=>t.id);
  for(const t of old)rows[t.index]="";
  for(const t of best.next){
    const [startX,startY]=t.a,[endX,endY]=t.b;
    const patch=t.layer===12?{centerX:startX,centerY:startY}:{layerId:t.layer,startX,startY,endX,endY};
    rows[t.index]=t.head+"||"+JSON.stringify({...t.p,...patch})+"|"+(text.includes("\r\n")?"\r\n":"\n");
  }
  return {text:rows.join(""),edits:[{ids,from:via.a,to:best.v,removedVias:drop.map(v=>v.id),
    beforeMil:length(old),afterMil:best.mil,attempts}]};
}

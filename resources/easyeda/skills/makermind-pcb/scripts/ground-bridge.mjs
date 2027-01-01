import {clearanceObstacles,obstacleGap} from "./repair-bends.mjs";
import {randomBytes} from "node:crypto";

const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v);
const round=x=>+x.toFixed(4);
const key=p=>p.join(",");
export function groundBridge(text,geo,refs,rules){
  const skip={text,edits:[]};
  if(!refs.length||geo.pours.length||geo.outlinePts.length!==4)return skip;
  const tracks=geo.tracks.map(t=>({...t,a:[t.x1,t.y1],b:[t.x2,t.y2]}));
  const ground=tracks.filter(t=>t.net==="GND"&&t.layer===1);
  const targets=geo.vias.filter(v=>v.net==="GND");
  const obs=[...clearanceObstacles(geo),...tracks];
  const [x,y,u,v]=rules.antenna;
  const corners=[[x,y],[u,y],[u,v],[x,v]];
  obs.unshift({x,y,u,v,edges:corners.map((a,i)=>({a,b:corners[(i+1)%4],width:0})),layer:12});
  const clear=(a,b,width,layer)=>{
    const m=width/2+rules.clearanceMil,r=geo.outline;
    if([a,b].some(([x,y])=>Math.min(x-r.x1,y-r.y1,r.x2-x,r.y2-y)<m))return false;
    return obs.every(o=>o.net==="GND"&&!(layer===12&&(o.edges||o.layer===12))||
      layer!==12&&o.layer!==12&&o.layer!==layer||obstacleGap({a,b,width},o)>=rules.clearanceMil);
  };
  let best;
  // A pair of reported pads may be on a board without a ground via.
  // Search orthogonal channels with 45 degree entries at both corners.
  if(refs.length===2&&!targets.length){
    const pads=refs.map(ref=>geo.pads.find(p=>p.ref+"."+p.num===ref&&p.net==="GND"&&p.layer===1));
    if(pads.some(p=>!p)||!ground.length)return skip;
    const width=Math.max(...ground.map(t=>t.width));
    for(const flip of [false,true]){
      const swap=([x,y])=>flip?[y,x]:[x,y];
      const [[x,y],[u,v]]=pads.map(p=>swap([p.x,p.y])).sort((a,b)=>a[0]-b[0]);
      const sign=Math.sign(v-y),height=Math.abs(v-y);
      for(let mid=x+width;mid<=u-width;mid+=2){
        for(let cut=width;cut<=Math.min(mid-x,u-mid,height/2);cut+=2){
          const points=[[x,y],[mid-cut,y],[mid,y+sign*cut],[mid,v-sign*cut],[mid+cut,v],[u,v]]
            .map(p=>swap(p).map(round));
          const route=points.slice(1).map((b,i)=>({a:points[i],b,layer:1})).filter(t=>dist(t.a,t.b)>0.001);
          const length=route.reduce((n,t)=>n+dist(t.a,t.b),0);
          if(best&&best.length<=length||route.some(t=>dist(t.a,t.b)<1||!clear(t.a,t.b,width,1)))continue;
          best={refs,route,width,length};
        }
      }
    }
  }
  for(const ref of refs){
    const pad=geo.pads.find(p=>p.ref+"."+p.num===ref&&p.net==="GND");
    if(!pad)continue;
    const group=new Map();
    const add=p=>group.set(key(p),p);
    for(const t of ground)for(const p of [t.a,t.b])if(dist(p,[pad.x,pad.y])<0.1)add(p);
    for(let n=-1;n!==group.size;){
      n=group.size;
      for(const t of ground)if(group.has(key(t.a))||group.has(key(t.b))){add(t.a);add(t.b)}
    }
    if(targets.some(t=>group.has(key([t.x,t.y]))))continue;
    for(const a of group.values()){
      const width=ground.find(t=>!dist(t.a,a)||!dist(t.b,a)).width;
      for(const target of targets){
        const end=[target.x,target.y];
        for(let d=30;d<=110;d+=5)for(let i=0;i<8;i++){
          const via=a.map((p,j)=>round(p+d*Math.round(Math.cos((i-2*j)*Math.PI/4))));
          if(ground.some(t=>{
            const other=!dist(a,t.a)?t.b:!dist(a,t.b)?t.a:null;
            return other&&(other[0]-a[0])*(via[0]-a[0])+(other[1]-a[1])*(via[1]-a[1])>0.001;
          }))continue;
          if(!clear(via,via,target.width,12)||!clear(a,via,width,1))continue;
          const delta=end.map((n,k)=>n-via[k]),len=Math.min(...delta.map(Math.abs));
          for(const first of [true,false]){
            const elbow=delta.map((n,k)=>round(first?via[k]+Math.sign(n)*len:end[k]-Math.sign(n)*len));
            const route=[{a,b:via,layer:1},{a:via,b:elbow,layer:2},{a:elbow,b:end,layer:2}].filter(t=>dist(t.a,t.b)>0.001);
            const length=route.reduce((n,t)=>n+dist(t.a,t.b),0);
            if(best&&best.length<=length||route.some(t=>dist(t.a,t.b)<1||!clear(t.a,t.b,width,t.layer)))continue;
            best={ref,via,route,width,length,diameter:target.width,hole:target.hole};
          }
        }
      }
    }
  }
  if(!best)return skip;
  const rows=text.trimEnd().split(/\r?\n/);
  if(!rows.at(-1).endsWith("|"))rows[rows.length-1]+="|";
  const templates={};
  let ticket=0;
  for(const row of rows){
    const [h,b]=row.split("||");
    if(!h.startsWith("{"))continue;
    const head=JSON.parse(h);
    ticket=Math.max(ticket,head.ticket||0);
    if(!["LINE","VIA"].includes(head.type)||!b||b==="|")continue;
    const p=JSON.parse(b.replace(/\|$/,""));
    if(p.netName==="GND"&&!p.locked&&!p.groupId&&
      (head.type==="LINE"||p.viaType==="NORMAL"))templates[head.type]=p;
  }
  if(!templates.LINE||best.via&&!templates.VIA)return skip;
  const ids=[];
  function emit(type,data){
    const id=randomBytes(8).toString("hex");
    ids.push(id);
    rows.push(JSON.stringify({type,ticket:++ticket,id})+"||"+JSON.stringify({...templates[type],...data})+"|");
  }
  for(const {a,b,layer} of best.route)emit("LINE",{startX:a[0],startY:a[1],endX:b[0],endY:b[1],layerId:layer,width:best.width});
  if(best.via)emit("VIA",{centerX:best.via[0],centerY:best.via[1],viaDiameter:best.diameter,holeDiameter:best.hole});
  return {text:rows.join("\n").slice(0,-1),edits:[{...best,ids}]};
}

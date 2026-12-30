import {edgeGap} from "./copper-review.mjs";
const minus=([x,y],[u,v])=>[x-u,y-v];
const len=v=>Math.hypot(...v);
const cross=([x,y],[u,v])=>x*v-y*u;
const move=(p,d,t)=>p.map((v,i)=>Number((v+t*d[i]).toFixed(4)));
const same=(p,q)=>len(minus(p,q))<0.00001;
const other=(l,p)=>same(l.a,p)?l.b:l.a;
const touches=(l,p)=>edgeGap(l,{a:p,b:p,width:0})<=-l.width/2+1e-5;
const size=l=>len(minus(l.b,l.a));

function slide(mid,ends,distance){
  const d=minus(mid.b,mid.a),newEnds=[];
  for(const [i,p] of [mid.a,mid.b].entries()){
    const q=other(ends[i],p),v=minus(q,p);
    const t=distance*len(d)/cross(d,v);
    if(!Number.isFinite(t)||t>=1||Math.abs(t)*len(v)>15)return;
    const point=move(p,v,t);
    if(len(minus(q,point))<1)return;
    newEnds.push(point);
  }
  const [a,b]=newEnds;
  if(len(minus(b,a))<1||minus(b,a).reduce((s,x,i)=>s+x*d[i],0)<=0)return;
  return [{...mid,a,b},...ends.map((l,i)=>({...l,[same(l.a,i?mid.b:mid.a)?"a":"b"]:newEnds[i]}))];
}

// Allow a sliding T only when both arms remain collinear and attached. All external endpoints, nets, layers and widths stay fixed.
export function repairBends(text,native,{limit=6,attempts=3,blocked=[]}={}){
  const rows=text.split(/(?<=\n)/),tracks=[],fixed=native.placement.flatMap(c=>c.pads.map(p=>p.at));
  let pcb=false;
  rows.forEach((row,index)=>{
    if(!/^\{"type":"(DOCHEAD|LINE|VIA|ARC)"/.test(row))return;
    const [h,b]=row.trimEnd().split("||");
    if(!b||b==="|")return;
    const {type,id}=JSON.parse(h),p=JSON.parse(b.replace(/\|$/,""));
    if(type==="DOCHEAD"){pcb=p.docType==="PCB";return}
    if(!pcb||!p.netName)return;
    if(type==="VIA"){fixed.push([p.centerX,p.centerY]);return}
    if(type==="ARC")throw Error("Arc endpoint constraints require manual review");
    if([1,2].includes(p.layerId))tracks.push({a:[p.startX,p.startY],b:[p.endX,p.endY],
      width:p.width,layer:p.layerId,net:p.netName,id,index,p,h});
  });
  const conflicts=(list,all)=>list.flatMap(a=>all.filter(b=>b.net!==a.net&&a.layer===b.layer&&edgeGap(a,b)<limit-1e-9).map(b=>[a,b]));
  const edits=[];
  for(let pass=0;pass<Math.min(attempts,3);pass++){
    const bad=conflicts(tracks,tracks);
    if(!bad.length)break;
    let best;
    for(const mid of new Set(bad.map(([a])=>a))){
      const extra=[];
      const ends=[mid.a,mid.b].map((p,i)=>{
        if(fixed.some(q=>len(minus(p,q))<0.1))return;
        const links=tracks.filter(l=>l!==mid&&l.layer===mid.layer&&touches(l,p));
        if(!links.every(l=>l.net===mid.net&&(same(l.a,p)||same(l.b,p))))return;
        if(links.length===2){
          const [u,v]=links.map(l=>minus(other(l,p),p));
          if(Math.abs(cross(u,v))>1e-6||u[0]*v[0]+u[1]*v[1]>=0)return;
          extra.push({line:links[1],p,i});
        }else if(links.length!==1)return;
        return links[0];
      });
      if(!ends.every(Boolean)||ends[0]===ends[1])continue;
      const old=[mid,...ends,...extra.map(e=>e.line)];
      if(old.some(l=>blocked.includes(l.id)||l.p.locked||l.p.groupId||edits.some(e=>e.ids.includes(l.id))))continue;
      const rest=tracks.filter(l=>!old.includes(l));
      if(rest.some(l=>l.layer===mid.layer&&l.net===mid.net&&[l.a,l.b].some(p=>touches(mid,p)))||
        fixed.some(p=>touches(mid,p)))continue;
      const removed=conflicts(old,rest).length;
      for(const sign of [-1,1])for(let n=1;n<=16;n++){
        const delta=n*sign/2,trial=slide(mid,ends,delta);
        if(!trial)continue;
        let valid=true;
        for(const {line,p,i} of extra){
          const point=i?trial[0].b:trial[0].a,q=other(line,p);
          const u=minus(p,q),v=minus(point,q);
          if(len(v)<1||u[0]*v[0]+u[1]*v[1]<=0)valid=false;
          trial.push({...line,[same(line.a,p)?"a":"b"]:point});
        }
        if(!valid||conflicts(trial,rest).length)continue;
        const cost=trial.reduce((s,l,i)=>s+Math.abs(size(l)-size(old[i])),0)+Math.abs(delta);
        if(!best||removed>best.removed||removed===best.removed&&cost<best.cost)
          best={old,trial,removed,cost,delta};
        break;
      }
    }
    if(!best)break;
    edits.push({net:best.old[0].net,ids:best.old.map(l=>l.id),offsetMil:best.delta,removed:best.removed});
    best.trial.forEach((l,i)=>{
      Object.assign(best.old[i],l);
      const [startX,startY]=l.a,[endX,endY]=l.b;
      rows[l.index]=l.h+"||"+JSON.stringify({...l.p,startX,startY,endX,endY})+rows[l.index].slice(rows[l.index].lastIndexOf("}")+1);
    });
  }
  return {text:rows.join(""),edits,remaining:conflicts(tracks,tracks).length/2};
}

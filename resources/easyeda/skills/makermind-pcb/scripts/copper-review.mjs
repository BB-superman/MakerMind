// Coordinates and distances in mil. Segment ends are round.
function pointGap([x,y],{a:[u,v],b:[s,t]}){
  const dx=s-u,dy=t-v;
  const f=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-u-f*dx,y-v-f*dy);
}
function side({a:[x,y],b:[u,v]},[s,t]){
  return (u-x)*(t-y)-(v-y)*(s-x);
}
export function edgeGap(a,b){
  const crossing=side(a,b.a)*side(a,b.b)<0&&side(b,a.a)*side(b,a.b)<0;
  const d=crossing?0:Math.min(pointGap(a.a,b),pointGap(a.b,b),pointGap(b.a,a),pointGap(b.b,a));
  return d-(a.width+b.width)/2;
}

function rect(p){
  const angle=p?.padAngle??0,d=p?.defaultPad;
  if(d?.padType!=="RECT"||angle%90||!(d.width>0&&d.height>0)||p.specialPad?.length)return;
  const [w,h]=angle%180?[d.height,d.width]:[d.width,d.height];
  return {x:p.centerX,y:p.centerY,w,h,angle,offset:Math.hypot(p.padOffsetX||0,p.padOffsetY||0)};
}

export function reviewCopper(text,native,errors,limit=6){
  const footprints=new Map(),lines=[];
  let doc;
  for(const line of text.split(/\r?\n/)){
    if(!/^\{"type":"(DOCHEAD|PAD|LINE)"/.test(line))continue;
    const [head,body]=line.split("||");
    if(!body||body==="|")continue;
    const {type,id}=JSON.parse(head),p=JSON.parse(body.replace(/\|$/,""));
    if(type==="DOCHEAD"){doc=p;continue}
    if(type==="PAD"&&doc?.docType==="FOOTPRINT"){
      const key=doc.uuid+"."+p.num;
      footprints.set(key,footprints.has(key)?null:p);
    }
    if(type!=="LINE"||!p.netName||![1,2].includes(p.layerId)||doc?.docType!=="PCB")continue;
    const {startX:x,startY:y,endX:u,endY:v,width}=p;
    lines.push({id,net:p.netName,layer:p.layerId,a:[x,y],b:[u,v],width,
      left:Math.min(x,u)-width/2,right:Math.max(x,u)+width/2});
  }
  const refs=new Map(Object.values(native.pcb.components).map(({props:p})=>[p.Designator,p.Footprint]));
  function pad(label){
    const i=label.lastIndexOf(".");
    return rect(footprints.get(refs.get(label.slice(0,i))+label.slice(i)));
  }
  const intra=errors.filter(e=>e.kind==="INTRA").map(e=>{
    const a=pad(e.a),b=pad(e.b);
    const row={a:e.a,b:e.b,originalMm:e.gap};
    if(!a||!b)return {...row,state:"unsupported"};
    const dx=Math.max(0,Math.abs(a.x-b.x)-(a.w+b.w)/2);
    const dy=Math.max(0,Math.abs(a.y-b.y)-(a.h+b.h)/2);
    // Bound the gap conservatively even if the offset uses a different rotation convention.
    const lowerMm=Math.max(0,Math.hypot(dx,dy)-a.offset-b.offset)*0.0254;
    return {...row,angles:[a.angle,b.angle],lowerMm,state:lowerMm>=0.076?"disputed":"review"};
  });
  const conflicts=[];
  lines.sort((a,b)=>a.left-b.left);
  for(let i=0;i<lines.length;i++){
    const a=lines[i];
    for(let j=i+1;j<lines.length&&lines[j].left<a.right+limit;j++){
      const b=lines[j];
      if(a.layer!==b.layer||a.net===b.net)continue;
      const gapMil=edgeGap(a,b);
      if(gapMil<limit-1e-9)conflicts.push({layer:a.layer,gapMil,lines:[a,b].map(({id,net,a,b,width})=>({id,net,a,b,width}))});
    }
  }
  return {tracks:lines.length,limit,intra,conflicts,productionEligible:false};
}

import {clearanceObstacles,obstacleGap} from "./repair-bends.mjs";


// Horizontal escape from both pads, one diagonal and an optional vertical leg.
function* paths(a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],sx=Math.sign(dx),sy=Math.sign(dy);
  const w=Math.abs(dx),h=Math.abs(dy);
  const point=(x,y)=>[+(a[0]+sx*x).toFixed(4),+(a[1]+sy*y).toFixed(4)];
  for(let x=0;x<w;x++){
    const d=Math.min(w-x,h);
    if(d<1)continue;
    for(const v of [0,h-d]){
      if((x&&v)||(w-x-d>1e-6&&h-d-v>1e-6))continue;
      const pts=[a,point(x,0),point(x,v),point(x+d,v+d),point(x+d,h),b];
      yield pts.filter((p,i)=>!i||String(p)!==String(pts[i-1]));
    }
  }
}

export function shortenPairs(text,geo,names,limit=10){
  const rows=text.split(/(?<=\n)/),edits=[],skipped=[];
  if(geo.pours.length)throw Error("仅允许铺铜前改线");
  let obstacles=clearanceObstacles(geo);
  let tracks=geo.tracks.map(t=>({...t,a:[t.x1,t.y1],b:[t.x2,t.y2]}));
  for(const net of names){
    const pads=geo.pads.filter(p=>p.net===net);
    const original=tracks.filter(t=>t.net===net);
    const events=[];
    let pcb=false;
    rows.forEach((line,index)=>{
      if(!/^\{"type":"(DOCHEAD|LINE|VIA|ARC)"/.test(line))return;
      const [head,body]=line.trimEnd().split("||");
      if(!body||body==="|")return;
      const {type,id}=JSON.parse(head),p=JSON.parse(body.replace(/\|$/,""));
      if(type==="DOCHEAD")pcb=p.docType==="PCB";
      else if(pcb&&p.netName===net)events.push({index,head,p,type,id});
    });
    const lines=events.filter(e=>e.type==="LINE"),vias=events.filter(e=>e.type==="VIA");
    if(pads.length!==2||pads.some(p=>p.layer!==1)||!lines.length||original.length!==lines.length||
       vias.length!==geo.vias.filter(v=>v.net===net).length||events.some(e=>e.p.locked||e.p.groupId||e.type==="ARC"||(e.type==="VIA"&&e.p.viaType!=="NORMAL"))||
       lines.some(e=>e.p.width!==lines[0].p.width))continue;
    const endpoints=original.flatMap(t=>t.layer===1?[t.a,t.b]:[]);
    const anchors=pads.map(p=>endpoints.find(([x,y])=>Math.hypot(x-p.x,y-p.y)<0.01));
    if(anchors.some(p=>!p))continue;
    const width=lines[0].p.width;
    const others=tracks.filter(t=>t.net!==net);
    const avoid=[...obstacles,...others].filter(o=>o.net!==net&&[1,12].includes(o.layer));
    const length=ls=>ls.reduce((n,l)=>n+Math.hypot(l.a[0]-l.b[0],l.a[1]-l.b[1]),0);
    let best;
    for(const pts of paths(...anchors.sort((a,b)=>a[0]-b[0]))){
      const trial=pts.slice(1).map((b,i)=>({net,a:pts[i],b,width,layer:1}));
      if(trial.length>lines.length||trial.some(l=>length([l])<1))continue;
      const mil=length(trial);
      if(mil>=length(original)-1e-5||best&&mil>=best.mil-1e-5)continue;
      if(trial.some(l=>avoid.some(o=>obstacleGap(l,o)<limit-1e-6)))continue;
      best={trial,mil};
    }
    if(!best){skipped.push(net);continue}
    const {trial,mil}=best;
    const eol=lines.map(e=>rows[e.index].slice(rows[e.index].lastIndexOf("}")+1));
    for(const e of events)rows[e.index]="";
    trial.forEach(({a:[startX,startY],b:[endX,endY]},i)=>{
      const {head,p,index}=lines[i];
      rows[index]=head+"||"+JSON.stringify({...p,startX,startY,endX,endY,layerId:1})+eol[i];
    });
    edits.push({net,ids:events.map(e=>e.id),removedVias:vias.length,removedTracks:lines.length-trial.length,
      anchors,beforeMil:length(original),afterMil:mil});
    tracks=[...others,...trial];
    obstacles=obstacles.filter(o=>o.net!==net||o.edges);
  }
  return {text:rows.join(""),edits,skipped};
}



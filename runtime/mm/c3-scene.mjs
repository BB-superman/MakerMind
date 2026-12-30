export function boardScene(text,native,job){
  const traces=[],vias=[],bodies=[],markers=[];
  let pcb=false,outline;
  for(const row of text.split(/\r?\n/)){
    if(!/^\{"type":"(DOCHEAD|POLY|VIA|LINE)"/.test(row))continue;
    const [header,body]=row.split("||");
    if(!body||body==="|")continue;
    const {type}=JSON.parse(header),p=JSON.parse(body.replace(/\|$/,""));
    if(type==="DOCHEAD"){pcb=p.docType==="PCB";continue}
    if(!pcb)continue;
    if(p.polyType==="BOARD_OUTLINE"){outline=p.path;continue}
    if(type==="VIA")vias.push(p);
    else if(type==="LINE"&&p.netName&&[1,2].includes(p.layerId))traces.push(p);
  }
  if(outline?.[0]!=="R")throw Error("成果页需要矩形板框");
  const [,left,top,w,h]=outline;
  const mm=n=>Number((n*.0254).toFixed(5));
  const xy=(x,y)=>[mm(x-left-w/2),mm(y-top+h/2)];
  for(const c of native.placement){
    const body=job.parameters?.envelopes?.find(p=>p.ref===c.ref);
    if(body){
      bodies.push([body.xMm,body.yMm,body.widthMm,body.depthMm,body.heightMm,body.angle]);
      continue;
    }
    const part=job.heights.find(p=>p.ref===c.ref);
    const dims=part?.title.match(/_L([\d.]+)-W([\d.]+)-H/);
    const [x,y,angle=0]=c.at;
    if(c.layer===1&&dims&&part.heightMm>0&&Number(dims[1])>0&&Number(dims[2])>0)
      bodies.push([...xy(x,y),Number(dims[1]),Number(dims[2]),part.heightMm,angle]);
    else markers.push([...xy(x,y),c.layer]);
  }
  return {bodies,markers,
    tracks:traces.map(p=>[...xy(p.startX,p.startY),...xy(p.endX,p.endY),mm(p.width),p.layerId]),
    holes:vias.map(p=>[...xy(p.centerX,p.centerY),mm(p.viaDiameter),mm(p.holeDiameter)])};
}

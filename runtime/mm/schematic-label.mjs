// Adapted from zhoushoujianwork/easyeda-agent 568b5437 (MIT),
// internal/app/cmd_sch_autoconnect.go: acNetLabelStub, predictedMarkerBBox,
// markerWireCrossReasons; see makermind-pcb/provenance/easyeda-agent/LICENSE.txt.
// The local writer aligns right-facing labels back onto their own stubs.
const grid = 5;
const snap = value => Math.ceil(value/grid)*grid;
const width = net => 4.5*Buffer.byteLength(net);
const span = ([x,y],[a,b]) => [Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)];
const touch = (a,b) => a[0]<=b[2] && b[0]<=a[2] && a[1]<=b[3] && b[1]<=a[3];
const legs = points => points.slice(1).map((p,i)=>span(points[i],p));

function envelope({net,points}) {
  const segments=legs(points);
  // A switch loop gets its label on the longest horizontal span in mergeRails.
  const [x,y]=points.at(-1), [px]=points.at(-2);
  const longest=segments.reduce((a,b)=>a[2]-a[0]>=b[2]-b[0]?a:b);
  const w=width(net);
  const left=points.length>4 ? Math.round((longest[0]+longest[2])/10)*5-w/2 : px<x?x-w:x;
  const bottom=points.length>4?longest[1]:y;
  return [...segments,[left,bottom,left+w,bottom+9]];
}
const blocked = (a,b) => a.some(r=>b.some(q=>touch(r,q)));

function obstacles(design,geometry,sch){
  const fixed=sch.wires.flatMap(w=>w.label?envelope(w):legs(w.points));
  for(const {at:[x,y],kind,net} of sch.flags){
    const half=Math.max(12,3*net.length);
    fixed.push([x-half,y-(kind==="down"?22:0),x+half,y+(kind==="up"?22:0)]);
  }
  const exits=[], bodies=[];
  for(const {id,ic} of design.parts){
    const {pins=[],bbox,place}=geometry.get(id)??{};
    // Derive the symbol centre from the actual translated pins during replay.
    const pin=pins.find(p=>p.sheetAt&&p.at);
    const angle=(place?.[2]||0)*Math.PI/180;
    const c=Math.round(Math.cos(angle)),s=Math.round(Math.sin(angle));
    if(bbox && (pin || place)){
      const rotate=([x,y])=>[c*x-s*y,s*x+c*y];
      const offset=pin&&rotate(pin.at);
      const [x,y]=pin?pin.sheetAt.map((v,i)=>v-offset[i]):place;
      const corner=(u,v)=>rotate([u,v]).map((n,i)=>n+(i?y:x));
      bodies.push({id,box:span(corner(bbox.x1,bbox.y1),corner(bbox.x2,bbox.y2))});
    }
    for(const p of pins){
      if(!p.sheetAt)continue;
      const [x,y]=p.sheetAt;
      const direction=angle+(Number(p.rotation||0)+(ic?0:180))*Math.PI/180;
      const reach=!p.net||/^(?:D?NC\d*|N\/C)$/i.test(p.net)?30:0;
      exits.push({x,y,box:span(p.sheetAt,[x+Math.round(Math.cos(direction))*reach,y+Math.round(Math.sin(direction))*reach])});
    }
  }
  return {fixed,exits,bodies};
}

function* candidates({tip,x,y,dx,dy,net},bank){
  const min=snap(width(net)+2*grid);
  const length=bank?Math.max(40,min):Math.max(min,20,snap(6*net.length+12));
  if(dx){
    yield [tip,[x+dx*length,y]];
    // Keep text on the stub even when facing a neighbouring part.
    if(min<length)yield [tip,[x+dx*min,y]];
    for(const rise of [10,-10,20,-20,30,-30]){
      for(const run of [10,20,30])
        yield [tip,[x+dx*run,y],[x+dx*run,y+rise],[x+dx*(run+min),y+rise]];
    }
  }else{
    // Native labels must remain horizontal. No netport is introduced.
    for(const run of [10,20,30,40])for(const sign of [-1,1])
      yield [tip,[x,y+dy*run],[x+sign*length,y+dy*run]];
  }
}

export function placeSignalLabels(pending,design,geometry,sch) {
  if(!pending.length)return;
  const {fixed,exits,bodies}=obstacles(design,geometry,sch);
  const choices=pending.map(p=>{
    const bank=p.dx && pending.some(q=>q!==p&&q.ref===p.ref&&q.dx===p.dx&&q.x===p.x);
    const others=exits.filter(q=>q.x!==p.x||q.y!==p.y).map(q=>q.box);
    // Only the first leg may touch its own body at an outward-facing pin.
    const hitsBody = ({boxes}) => bodies.some(({id,box})=>{
      const [left,bottom,right,top]=box;
      const outward = (p.dx<0 && p.x===left) || (p.dx>0 && p.x===right) ||
        (p.dy<0 && p.y===bottom) || (p.dy>0 && p.y===top);
      return boxes.some((leg,i)=>!(i===0 && id===p.ref && outward) && touch(leg,box));
    });
    return [...candidates(p,bank)].map(points=>{
      const wire={net:p.net,points,label:true};
      return {wire,boxes:envelope(wire)};
    }).filter(c=>!hitsBody(c)&&!blocked(c.boxes,fixed)&&!blocked(c.boxes,others));
  });
  // Resolve scarce placements first, reserving both the wire and the label.
  const order=choices.map((_,i)=>i).sort((a,b)=>choices[a].length-choices[b].length);
  const selected=[];
  let budget=4096;
  function search(i){
    if(i===order.length)return true;
    const index=order[i];
    for(const option of choices[index]){
      if(--budget<0)return false;
      if(selected.some(s=>s&&blocked(s.boxes,option.boxes)))continue;
      selected[index]=option;
      if(search(i+1))return true;
      selected[index]=null;
    }
    return false;
  }
  if(!search(0)){
    const p=pending[order[0]];
    throw Error("网络标签未找到安全位置，请调整器件间距或引脚方向，优先检查 "+p.ref+" "+p.net);
  }
  for(const choice of selected)sch.wires.push(choice.wire);
}

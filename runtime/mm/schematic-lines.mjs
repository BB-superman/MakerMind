// Native library pin angles point outwards. Inline recipe symbols use the reverse convention.
export function connectBlock(design, parts, geometry, sch) {
  const rows = [];
  const wire = (net, ...points) => sch.wires.push({net,points,label:false});
  const flag = (net,at,kind) => sch.flags.push({net,at,kind});
  const label = () => { sch.wires.at(-1).label=true; };
  for (const part of parts) {
    const measured = geometry.get(part.id);
    if (!measured) throw Error("几何阶段缺少器件 "+part.id);
    for (const pin of measured.pins || []) {
      const net = pin.net;
      if (!net || /^(?:NC|DNC\d*)$/i.test(net)) continue;
      if (!Array.isArray(pin.sheetAt) || pin.sheetAt.length!==2) throw Error("无法读取真实引脚坐标 "+part.id+"."+pin.num);
      const angle = ((Math.round(Number(pin.rotation || 0)) + (part.ic ? 0 : 180))%360+360)%360;
      const dir = {0:[1,0],90:[0,1],180:[-1,0],270:[0,-1]}[angle];
      if (!dir) throw Error(part.id+"."+pin.num+" 引脚方向不支持");
      const style = design.powers?.[net];
      const kind = ["up","down"].includes(style) ? style : /(?:GND|VSS|0V)$/i.test(net) ? "down" :
        /^(?:\+|[0-9]+V[0-9]*$|VCC|VDD|VBUS|VIN)/i.test(net) ? "up" : null;
      const [x,y] = pin.sheetAt.map(Number);
      rows.push({ref:part.id,net,kind,x,y,dx:dir[0],dy:dir[1],tip:[x,y]});
    }
  }
  const used = new Set();
  // A four-leg pushbutton has two duplicated contacts. Connect around the body.
  for (const part of parts.filter(p=>/^SW/.test(p.id))) {
    const pins = rows.filter(p=>p.ref===part.id).sort((a,b)=>a.y-b.y||a.x-b.x);
    if (pins.length!==4 || pins[1].y>=pins[2].y) continue;
    for (const i of [0,2]) {
      const a=pins[i], b=pins[i+1];
      if (a.net!==b.net || a.y!==b.y || a.dx!==-1 || b.dx!==1) continue;
      const y=a.y+(i?35:-35), l=[a.x-15,y], r=[b.x+15,y];
      wire(a.net,a.tip,[l[0],a.y],l,r,[r[0],b.y],b.tip);
      if (a.kind) flag(a.net,r,a.kind);
      else label();
      used.add(a); used.add(b);
    }
  }
  const sides = new Map();
  for (const p of rows.filter(p=>!used.has(p))) {
    const key=p.dx ? "H:"+p.x+":"+p.dx : "V:"+p.y+":"+p.dy;
    if (!sides.has(key)) sides.set(key,[]);
    sides.get(key).push(p);
  }
  for (const side of sides.values()) {
    if (side[0].dy) {
      side.sort((a,b)=>a.x-b.x);
      for(let i=0;i<side.length;i++){
        const p=side[i],y=p.y+20*p.dy;
        wire(p.net,p.tip,[p.x,y]);
        if(!p.kind) { label(); continue; }
        let last=p;
        while(side[i+1]?.net===p.net && side[i+1].ref===p.ref && side[i+1].x-last.x<=35){
          const q=side[++i];
          wire(p.net,q.tip,[q.x,y]);
          wire(p.net,[last.x,y],[q.x,y]);
          last=q;
        }
        // A downward ground over a top pin (or supply under a bottom pin)
        // needs a dogleg to keep its body out of the pin bank.
        const inward=(p.kind==="down") === (p.dy>0);
        if(inward){
          const at=[last.x+25,y+25*p.dy];
          wire(p.net,[last.x,y],[last.x,at[1]],at);
          flag(p.net,at,p.kind);
        } else flag(p.net,[last.x,y],p.kind);
      }
      continue;
    }
    side.sort((a,b)=>b.y-a.y);
    const groups=[];
    for (const p of side) {
      const last=groups.at(-1)?.at(-1);
      if (p.kind && p.net===last?.net && last.y-p.y<=(last.ref===p.ref?35:75)) groups.at(-1).push(p);
      else groups.push([p]);
    }
    // VIN and EN flank the regulator ground. A single supply rail crosses
    // the GND stub in its interior, with no electrical junction at the crossing.
    if(groups.length===3 && groups.every(g=>g.length===1) && side[0].kind==="up" &&
      side[1].kind==="down" && side[2].net===side[0].net && side.every(p=>p.ref===side[0].ref)){
      const [a,b,c]=side, x=a.x+a.dx*20, g=[b.x+b.dx*55,b.y];
      wire(a.net,a.tip,[x,a.y],[x,c.y],c.tip);
      flag(a.net,[x,a.y],"up");
      wire(b.net,b.tip,g);
      flag(b.net,g,"down");
      continue;
    }
    for (const group of groups) {
      const a=group[0], {net,dx,kind}=a;
      if (!kind) {
        // Fan tightly pitched signal banks out to a readable label pitch.
        const bank=side.filter(p=>!p.kind && p.ref===a.ref);
        const i=bank.indexOf(a);
        let lo=i, hi=i;
        while(lo>0 && bank[lo-1].y-bank[lo].y<15) lo--;
        while(hi<bank.length-1 && bank[hi].y-bank[hi+1].y<15) hi++;
        // Grow away from adjacent supply rails. If bounded on both sides
        // retain pin pitch instead of placing a bend on another net.
        const above=side.filter(p=>p.y>bank[lo].y).at(-1);
        const below=side.find(p=>p.y<bank[hi].y);
        const up=above?Math.max(0,Math.floor((above.y-bank[lo].y-10)/5)):Infinity;
        const down=below?Math.max(0,Math.floor((bank[hi].y-below.y-10)/5)):Infinity;
        const extra=Math.min(hi-lo,up+down);
        const rise=Math.min(up,Math.max(Math.ceil(extra/2),extra-down));
        const shift=5*(rise-Math.min(i-lo,extra));
        const elbow=10+5*(shift>0?i-lo:hi-i);
        const length=Math.max(20,Math.ceil((net.length*6+12)/5)*5);
        const at=[a.x+dx*(shift?elbow+length:length),a.y+shift];
        if (shift) wire(net,a.tip,[a.x+dx*elbow,a.y],[a.x+dx*elbow,at[1]],at);
        else wire(net,a.tip,at);
        label();
        continue;
      }
      const end=kind==="down"?group.at(-1):a;
      const sign=kind==="down"?-1:1;
      const near=side.filter(p=>p.net!==net && (p.y-end.y)*sign>0 && (p.y-end.y)*sign<35);
      // The power bar sits ten units above the origin. With a ground pin
      // one pitch higher, route the ground around the top of the bank.
      const over=kind==="down" && near.some(p=>p.kind==="up" && end.y-p.y<=25)
        && !side.some(p=>p.y>a.y && p.y-a.y<=40);
      const offset=near.some(p=>!p.kind)?65:near.length?(kind==="down"?75:35):20;
      const x=a.x+dx*(group.length===1&&!over?offset:20);
      for (const [i,p] of group.entries()) {
        wire(net,p.tip,[x,p.y]);
        if(i) wire(net,[x,group[i-1].y],[x,p.y]);
      }
      if(over){
        const at=[a.x+dx*65,a.y+30];
        wire(net,[x,a.y],[x,at[1]],at);
        flag(net,at,kind);
        continue;
      }
      const at=[a.x+dx*offset,end.y];
      if(group.length>1 && offset!==20) wire(net,[x,end.y],at);
      flag(net,at,kind);
    }
  }
}

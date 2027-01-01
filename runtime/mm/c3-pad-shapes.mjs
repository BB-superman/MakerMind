import { packages } from './skill-catalog.mjs'
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { skillsDirectory } from './skills.mjs';
const { edgeGap } = await import(pathToFileURL(join(skillsDirectory(), packages.geometry, 'scripts', 'copper-review.mjs')));

// Coordinates in footprint-local mil, before applying the component pose.
function transform([x,y],degrees) {
  const t=degrees*Math.PI/180, c=Math.cos(t), s=Math.sin(t);
  return ([u,v])=>[x+c*u-s*v,y+s*u+c*v];
}
function capsule(center,width,height,angle) {
  const move=transform(center,angle);
  const x=Math.max(0,width-height)/2,y=Math.max(0,height-width)/2;
  return {a:move([-x,-y]),b:move([x,y]),width:Math.min(width,height)};
}
export function padGeometry(p) {
  const origin=[p.centerX,p.centerY], angle=p.padAngle??0;
  const center=[origin[0]+(p.padOffsetX??0),origin[1]+(p.padOffsetY??0)];
  const {padType:type,width,height,path,radius}=p.defaultPad;
  if(p.specialPad?.length || radius) throw Error('Unsupported custom or rounded pad');
  const result={type,origin,center,layerId:p.layerId,plated:p.plated,hole:null};
  if(type==='POLYGON') {
    // Native paths already include the copper offset.
    const pts=path.filter(n=>n!=='L');
    if(pts.length<6||pts.length%2||!pts.every(Number.isFinite)) throw Error('Unsupported polygon');
    result.vertices=Array.from({length:pts.length/2},(_,i)=>pts.slice(i*2,i*2+2));
    if(result.vertices[0].every((v,i)=>v===result.vertices.at(-1)[i])) result.vertices.pop();
  } else if(type==='RECT') {
    const x=width/2,y=height/2;
    result.vertices=[[-x,-y],[x,-y],[x,y],[-x,y]].map(transform(center,angle));
  } else if(type==='OVAL'||(type==='ELLIPSE'&&width===height)) result.copper=capsule(center,width,height,angle);
  else throw Error('Unsupported C3 pad '+type);
  if(p.hole?.width>0) {
    if(p.hole.holeType==='ROUND' && p.hole.width===p.hole.height &&
       (type==='RECT'||result.copper) && !p.padOffsetX && !p.padOffsetY) {
      result.hole={...p.hole,slot:capsule(origin,p.hole.width,p.hole.height,0)};
      result.minRingMil=(Math.min(width,height)-p.hole.width)/2;
      return result;
    }
    if(p.hole.holeType!=='SLOT'||!result.copper) throw Error('Unsupported C3 hole');
    const slot=capsule(origin,p.hole.width,p.hole.height,angle+(p.relativeAngle??0));
    result.hole={...p.hole,relativeAngle:p.relativeAngle,slot};
    const axis={...result.copper,width:0};
    const deviation=Math.max(...[slot.a,slot.b].map(a=>edgeGap({a,b:a,width:0},axis)));
    result.minRingMil=(result.copper.width-slot.width)/2-deviation;
  }
  return result;
}

export function readC3PadShapes(file) {
  const bytes=readFileSync(file);
  const footprints=new Map(),components=new Map(),attrs=new Map(),nets=new Map(),holes=new Map();
  let doc;
  for(const [index,line] of bytes.toString().split(/\r?\n/).entries()) {
    const sep=line.indexOf('||');
    if(sep<0) continue;
    const {type,id}=JSON.parse(line.slice(0,sep));
    if(!['DOCHEAD','PAD','ATTR','COMPONENT','PAD_NET','FILL'].includes(type)) continue;
    const p=JSON.parse(line.slice(sep+2,line.endsWith('|')?-1:undefined));
    if(type==='DOCHEAD') {
      doc=p;
      if(doc.docType==='FOOTPRINT') footprints.set(doc.uuid,[]);
    } else if(doc?.docType==='FOOTPRINT'&&type==='FILL'&&p.layerId===12) {
      if(!holes.has(doc.uuid))holes.set(doc.uuid,[]);
      for(const path of p.path??[])if(Array.isArray(path)&&path[0]==='CIRCLE'&&path[3]>0)
        holes.get(doc.uuid).push({id,at:path.slice(1,3),diameter:2*path[3],line:index+1});
    } else if(doc?.docType==='FOOTPRINT'&&type==='PAD') {
      footprints.get(doc.uuid).push({id,line:index+1,pin:p.num,...padGeometry(p)});
    } else if(doc?.docType==='PCB') {
      if(type==='COMPONENT') components.set(id,p);
      if(type==='ATTR') attrs.set(p.parentId+'/'+p.key,p.value);
      if(type==='PAD_NET') {
        const [,component,,pad]=JSON.parse(id);
        nets.set(component+'/'+pad,p.padNet);
      }
    }
  }
  const pads=[],locators=[];
  for(const [componentId,{x,y,angle,layerId}] of components) {
    const ref=attrs.get(componentId+'/Designator'),footprint=attrs.get(componentId+'/Footprint');
    if(!ref||!footprints.has(footprint)) throw Error('Missing footprint '+componentId);
    for(const hole of holes.get(footprint)??[])locators.push({...hole,ref});
    for(const pad of footprints.get(footprint)) {
      const net=nets.get(componentId+'/'+pad.id);
      if(net==null) throw Error('Missing net binding '+ref+' '+pad.id);
      pads.push({...pad,componentId,ref,footprint,net,pose:{x,y,angle,layerId}});
    }
  }
  return {sha256:createHash('sha256').update(bytes).digest('hex'),unit:'mil',pads,locators};
}

function edges({vertices,copper}) {
  return copper?[copper]:vertices.map((a,i)=>({a,b:vertices[(i+1)%vertices.length],width:0}));
}
function inside([x,y],polygon) {
  let hit=false;
  for(const {a:[u,v],b:[s,t]} of polygon) {
    if((v>y)!==(t>y)&&x<u+(s-u)*(y-v)/(t-v)) hit=!hit;
  }
  return hit;
}
export function usbClearance({pads}) {
  if(pads.filter(p=>p.ref==='J2').length!==16) throw Error('Expected 16 J2 copper pads');
  return footprintClearance({pads},'J2');
}
export function footprintClearance({pads},ref) {
  const usb=pads.filter(p=>p.ref===ref).sort((a,b)=>a.center[0]-b.center[0]);
  const conflicts=[];
  for(const [i,a] of usb.entries()) for(const b of usb.slice(i+1)) {
    if(a.net&&a.net===b.net) continue;
    const ea=edges(a),eb=edges(b);
    const nested=(a.vertices&&inside(eb[0].a,ea))||(b.vertices&&inside(ea[0].a,eb));
    const gap=nested?0:Math.max(0,Math.min(...ea.flatMap(e=>eb.map(f=>edgeGap(e,f)))));
    if(gap<10-1e-9) conflicts.push({pins:[a.pin,b.pin],nets:[a.net,b.net],lines:[a.line,b.line],
      assigned:Boolean(a.net&&b.net),gapMil:Number(gap.toFixed(6)),requiredMil:10});
  }
  return conflicts;
}


// Match repeated pin names by their native local origin before applying copper offsets.
export function bindC3Copper(geometry,native) {
  const remaining=new Set(native.pads)
  const result=structuredClone(geometry)
  for(const f of result.footprints) for(const p of f.pads) {
    const matches=[...remaining].filter(q=>q.ref===f.ref && q.pin===String(p.num) &&
      Math.hypot(q.origin[0]-p.at[0],q.origin[1]-p.at[1])<.01)
    if(matches.length!==1) throw Error('Unmatched native pad '+f.ref+'.'+p.num)
    const [q]=matches
    remaining.delete(q)
    if((p.net==='NC'?'':p.net??'')!==(q.net??'')) throw Error('Native net mismatch '+f.ref+'.'+p.num)
    if(q.type==='RECT'){
      const [a,b,c]=q.vertices
      const span=(v,w)=>Math.hypot(v[0]-w[0],v[1]-w[1])
      Object.assign(p,{at:q.center,width:span(a,b),height:span(b,c),
        angle:Math.round(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI*1e6)/1e6})
    }
  }
  if(remaining.size)throw Error('Unmapped native copper')
  const gaps=result.footprints.flatMap(({ref})=>footprintClearance(native,ref).map(g=>({ref,...g})))
  result.nativeCopper={sha256:native.sha256,gaps,locators:native.locators??[]}
  return result
}

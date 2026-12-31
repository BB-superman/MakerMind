const radians=a=>a*Math.PI/180;
function point([x,y],[u,v,a]){
  return [u+x*Math.cos(radians(a))-y*Math.sin(radians(a)),
    v+x*Math.sin(radians(a))+y*Math.cos(radians(a))];
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function reviewPassiveBindings(design,snapshot){
  const rows=[];
  for(const part of design.parts){
    if(!part.lcsc||!/^[RC]\d+$/.test(part.id))continue;
    const ref=part.id,issues=[],size=ref==="C1"?"0402":"0603";
    const expectedValue=part.value+(ref.startsWith("R")?"Ω":"");
    const pinsMatch=pins=>pins.length===2&&["1","2"].every(n=>
      pins.some(p=>String(p.number??p.num)===n&&p.net===part.pins[n]));
    for(const side of ["sch","pcb"]){
      const found=Object.values(snapshot[side]?.components??{}).filter(c=>c.props.Designator===ref);
      if(found.length!==1){issues.push(side+" count");continue}
      const {props,pinInfoMap}=found[0];
      for(const [key,value] of Object.entries({"Supplier Part":part.lcsc,"Manufacturer Part":part.ic,
          "Supplier Footprint":size,Value:expectedValue})){
        if(props[key]!==value)issues.push(side+" "+key);
      }
      if(!pinsMatch(Object.values(pinInfoMap??{})))issues.push(side+" pins");
    }
    if(!pinsMatch(snapshot.placement.find(c=>c.ref===ref)?.pads??[]))issues.push("physical pads");
    rows.push({ref,code:part.lcsc,mpn:part.ic,size,issues});
  }
  return rows;
}

export function placementReview(design,geometry,snapshot){
  const issues=[],seen=new Set();
  let pads=0,maxOffsetMil=0;
  for(const f of geometry.footprints){
    const pose=design.pcb.place[f.ref];
    const actual=snapshot.placement.find(c=>c.ref===f.ref);
    if(!actual||!pose){issues.push(f.ref+" missing");continue}
    seen.add(f.ref);
    const angle=Math.abs(((actual.at[2]-pose[2])%360+540)%360-180);
    if(actual.layer!==1||angle>0.01||distance(pose,actual.at)>0.1)issues.push(f.ref+" pose");
    const remaining=actual.pads.slice();
    for(const pad of f.pads){
      const at=point(pad.at,pose);
      const matches=remaining.filter(p=>p.num===String(pad.num));
      const match=matches.sort((a,b)=>distance(a.at,at)-distance(b.at,at))[0];
      if(!match){issues.push(f.ref+"."+pad.num+" missing");continue}
      remaining.splice(remaining.indexOf(match),1);
      const offset=distance(at,match.at);
      maxOffsetMil=Math.max(offset,maxOffsetMil);
      if(offset>0.1)issues.push(f.ref+"."+pad.num+" position");
      if((match.net||"")!==(pad.net==="NC"?"":pad.net))issues.push(f.ref+"."+pad.num+" net");
      pads++;
    }
    if(remaining.length)issues.push(f.ref+" extra pads");
  }
  if(seen.size!==snapshot.placement.length||seen.size!==design.parts.length)issues.push("component count");
  const violations={};
  for(const v of snapshot.check.violations)violations[v.errorType]=(violations[v.errorType]??0)+1;
  const bindings=reviewPassiveBindings(design,snapshot);
  const catalog=design.parts.filter(p=>p.lcsc);
  for(const side of ["sch","pcb"]){
    const components=Object.values(snapshot[side]?.components??{});
    for(const p of catalog){
      const rows=components.filter(c=>c.props.Designator===p.id);
      if(rows.length!==1||rows[0].props["Supplier Part"]!==p.lcsc||
         rows[0].props["Manufacturer Part"]!==p.ic)issues.push(p.id+" "+side+" catalog");
    }
  }
  for(const row of bindings)for(const reason of row.issues)issues.push(row.ref+" "+reason);
  return {bindings,catalogCount:catalog.length,components:seen.size,pads,maxOffsetMil,issues,placementMatches:!issues.length,
    nativeState:snapshot.check.state,violations,productionEligible:false};
}


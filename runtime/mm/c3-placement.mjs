import {verifyC3Geometry} from "./c3-board.mjs";

const radians=a=>a*Math.PI/180;
function point([x,y],[u,v,a]){
  return [u+x*Math.cos(radians(a))-y*Math.sin(radians(a)),
    v+x*Math.sin(radians(a))+y*Math.cos(radians(a))];
}
function envelope(f,pose){
  const {x1,y1,x2,y2}=f.bbox;
  const corners=[[x1,y1],[x1,y2],[x2,y1],[x2,y2]].map(p=>point(p,pose));
  for(const p of f.pads){
    const [x,y]=point(p.at,pose);
    const [w,h]=((p.angle||0)+pose[2])%180?[p.height,p.width]:[p.width,p.height];
    corners.push([x-w/2,y-h/2],[x+w/2,y+h/2]);
  }
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
const overlaps=([x,y,r,t],[u,v,s,h],g)=>x<s+g&&r>u-g&&y<h+g&&t>v-g;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function placeC3(design,geometry,{locked={},side="right",strategy="compact"}={}){
  verifyC3Geometry(design,geometry);
  const {width:w,height:h}=design.board;
  const byRef=new Map(geometry.footprints.map(f=>[f.ref,f]));
  const place={},areas=[],trace=[];
  const anchors={U2:[Math.round(w/2),h-450,0],J2:[Math.round(w/2),206,0],
    U1:[170,h-160,0],J1:[350,Math.round(h/2),0],U3:[610,350,0],
    SW1:[200,180,0],SW2:[w-210,180,0],SW3:[side==="left"?210:w-210,600,0]};
  if(!byRef.has("SW3"))delete anchors.SW3;
  const compact=w===1600&&h===1350;
  if(compact)Object.assign(anchors,{J1:[120,840,90],J2:[800,180.5,0],U3:[480,350,0],
    SW2:[w-200,180,0],...(anchors.SW3?{SW3:[side==="left"?200:w-200,460,0]}:{})});
  const targets={C1:["U1","5"],C2:["U2","3"],C3:["U2","3"],C4:["U2","8"],
    C5:["U3","1"],C6:["U3","5"],R11:["U2","26"],R12:["U2","27"]};
  function legal(ref,box){
    const margin=ref==="J2"?0:10;
    return box[0]>=margin&&box[1]>=(compact&&ref==="J2"?-26:margin)&&box[2]<=w-margin&&box[3]<=h-margin&&
      !areas.some(other=>overlaps(box,other,25));
  }
  function put(ref,pose){
    const f=byRef.get(ref);
    if(!f||pose.length!==3||pose.some(v=>!Number.isFinite(v))||pose[2]%90)throw Error("Invalid placement "+ref);
    const rect=envelope(f,pose);
    if(compact&&ref==="J2"&&f.pads.some(p=>point(p.at,pose)[1]-p.height/2<12))
      throw Error("USB pad edge clearance");
    if(!legal(ref,rect))throw Error("Placement conflict "+ref);
    areas.push(rect);
    place[ref]=pose;
  }
  for(const [ref,pose] of Object.entries({...anchors,...locked}))put(ref,pose);
  const [mx,my]=place.U2;
  const antenna=[mx-300,my+225,mx+300,h];
  if(place.U2[2]!==0||my!==h-450||place.J2[1]!==anchors.J2[1]||place.J2[2]!==0)
    throw Error("Edge constraint conflict");
  const electrical=strategy==="electrical"||strategy==="balanced";
  const reserve=strategy==="channel"||strategy==="balanced";
  const priorities=reserve?["R11","R12","R9","R10"]:[];
  for(const ref of [...priorities,...Object.keys(targets),...byRef.keys()]){
    if(place[ref]||!byRef.has(ref))continue;
    const f=byRef.get(ref);
    const peers=f.pads.map(p=>Object.keys(place).flatMap(id=>byRef.get(id).pads
      .filter(q=>q.net===p.net&&p.net!=="NC").map(q=>point(q.at,place[id]))));
    const target=targets[ref];
    const targetPad=target&&byRef.get(target[0]).pads.find(p=>p.num===target[1]);
    const anchor=target&&point(targetPad.at,place[target[0]]);
    let best=null;
    for(const rotation of [0,90,180,270]){
      const bounds=envelope(f,[0,0,rotation]);
      for(let x=40;x<w;x+=20)for(let y=40;y<h;y+=20){
        const box=bounds.map((v,i)=>v+(i%2?y:x));
        if(!legal(ref,box))continue;
        const pose=[x,y,rotation];
        let cost=anchor?distance(anchor,pose)*(electrical?12:6):0;
        // Keep the USB breakout strip clear of unrelated parts, even if USB is off center.
        if(reserve&&!["R11","R12"].includes(ref)){
          const [jx,jy]=place.J2;
          const mid=Math.max(jy,Math.min(y,my));
          const center=jx+(mx-jx)*(mid-jy)/(my-jy);
          if(box[3]>=jy&&box[1]<=my)
            cost+=Math.max(0,Math.min(box[2],center+100)-Math.max(box[0],center-100))*(strategy==="balanced"?4:10);
        }
        if(compact){
          const group={C3:"C2",C4:"C2",C6:"C5",R2:"R1",R4:"R3",R7:"R6",R8:"R7",R10:"R9",R12:"R11"};
          const mate=place[group[ref]];
          if(mate){
            cost+=Math.min(Math.abs(x-mate[0]),Math.abs(y-mate[1]),80)*6;
            if(rotation%180!==mate[2]%180)cost+=250;
          }
        }
        for(const [i,p] of f.pads.entries()){
          if(!peers[i].length)continue;
          const at=point(p.at,pose);
          const weight=["3V3","GND"].includes(p.net)?0.25:electrical?2:1;
          cost+=Math.min(...peers[i].map(q=>distance(at,q)))*weight;
          if(electrical&&anchor&&p.net===targetPad.net)
            cost+=distance(at,anchor)*8;
        }
        if(!best||cost<best.cost)best={ref,pose,cost};
      }
    }
    if(!best)throw Error("No free site for "+ref);
    put(ref,best.pose);
    trace.push(best);
  }
  return {place,trace,antennaKeepoutMil:antenna,thermalDistancesMm:{
    regulator:distance(place.U1,place.U3)*0.0254,controller:distance(place.U1,place.U2)*0.0254},
    productionEligible:false};
}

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


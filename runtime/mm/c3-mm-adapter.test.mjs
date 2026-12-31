import test from "node:test";
import assert from "node:assert/strict";
import {c3MmInput,c3MilOutput} from "./c3-mm-adapter.mjs";
import {routePolicy} from "./route-policy.mjs";
import {checkSavedCopper} from "./c3-saved-copper.mjs";
import {createHash} from "node:crypto";
import {assessRoute} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";

function fixture(){
  const place={J2:[100,100,90],U1:[300,100,0],U2:[300,300,180],U3:[100,300,270]};
  const design={name:"C3Climate",board:{width:400,height:400,layers:2},
    parts:Object.keys(place).map(id=>({id,powerEntry:id==="J2",pins:{1:"S"},ic:"test"}))};
  const geometry={footprints:design.parts.map(({id:ref})=>({ref,bbox:{x1:-10,y1:-20,x2:30,y2:20},
    pads:[{num:"1",net:"S",width:14,height:12,at:[0,0],angle:90,layer:1,shape:"RECT"}]}))};
  geometry.footprints[0].pads.push({num:"A1B12",net:"GND",width:12,height:12,at:[20,0]});
  for(const x of [-20,20])geometry.footprints[2].pads.push({
    num:"49",net:"GND",width:28,height:28,at:[x,0],shape:"ELLIPSE",hole:14,layer:12});
  geometry.footprints[3].pads.push({num:"2",net:"NC",at:[20,0],width:10,height:12});
  return {design,geometry,placement:{place,antennaKeepoutMil:[200,360,400,400]}};
}
test("mil origins, off-centre bodies, pad rotation and copper round-trip",()=>{
  const f=fixture(),before=structuredClone(f);
  const {board,rules}=c3MmInput(f.design,f.geometry,f.placement,{locked:{U1:f.placement.place.U1}});
  assert.deepEqual(f,before);
  assert.equal(board.parts[0].x,2.54);
  assert.equal(board.parts[0].y,2.794);
  assert.equal(board.pads[0].angle,180);
  assert.ok(rules.locks.some(l=>l.ref==="U1"));
  board.tracks.push({net:"S",width:.254,layer:1,x1:2.54,y1:2.54,x2:7.62,y2:2.54});
  board.vias.push({net:"S",x:5.08,y:2.54,diameter:.6096,drill:.3048});
  const result=c3MilOutput(board,f.geometry);
  assert.deepEqual(result.place,f.placement.place);
  assert.deepEqual(result.tracks,[{net:"S",width:10,layer:1,points:[[100,100],[300,100]]}]);
  assert.deepEqual(result.vias,[{net:"S",at:[200,100],diameter:24,drill:12}]);
});
test("all physical GND pads survive, NC does not route, antenna and 10 mil hold",()=>{
  const {design,geometry,placement}=fixture();
  const {board,rules}=c3MmInput(design,geometry,placement);
  const ground=board.pads.filter(p=>p.net==="GND");
  assert.equal(new Set(ground.map(p=>p.id)).size,3);
  assert.equal(ground[1].shape,"circle");
  assert.equal(ground[1].drill,.3556);
  assert.equal(rules.planes.GND.anchor,ground[0].id);
  assert.deepEqual(rules.copperKeepouts[0].layers,[1,2]);
  assert.equal(rules.routeKeepouts[0].width,5.08);
  assert.equal(rules.minWidth,.254);
  assert.equal(rules.minClearance,.254);
  assert.equal(rules.maxDiagonalMm,3);
  assert.deepEqual(routePolicy(board,rules).jobs.map(j=>j.net),["S"]);
  geometry.footprints[0].pads.pop();
  assert.throws(()=>c3MmInput(design,geometry,placement),/供电入口/);
});
test("USB supply evidence selects a renamed input and excludes mounting tabs",()=>{
  const {design,placement,geometry}=fixture();
  Object.assign(design.parts[0],{powerEntry:false,id:"J42",pins:{2:"CC1",3:"CC2",4:"VBUS"}});
  geometry.footprints[0].ref="J42";
  geometry.footprints[0].pads.push({num:4,net:"GND",width:22,height:22,at:[0,15]});
  placement.place.J42=placement.place.J2;
  const {rules}=c3MmInput(design,geometry,placement);
  assert.equal(rules.powerEntryRef,"J42");
  assert.match(rules.planes.GND.anchor,/J42\.A1B12/);
  assert.equal(rules.locks.some(p=>p.ref==="U1"),false);
});
test("actual fill polygons, plated contact and unique power anchor required for ground exemption",()=>{
  const {design,placement,geometry}=fixture();
  design.parts=design.parts.slice(0,2);
  geometry.footprints=geometry.footprints.slice(0,2);
  geometry.footprints.forEach((f,i)=>f.pads=[{num:i?"return":"B2",net:"GND",height:28,width:28,
    shape:"CIRCLE",layer:i?1:12,hole:i?0:12,at:[0,0]}]);
  const read=end=>{
    const text=[1,2].map(layer=>JSON.stringify({type:"POURED",id:JSON.stringify(["POURED","plane"+layer])})+
      "||"+JSON.stringify({pourFill:[{fill:true,strokeWidth:0,path:[[2,2,"L",end,2,end,24,2,24,2,2]]}]})+"|").join("\n");
    const preview={candidate:createHash("sha256").update(text).digest("hex"),fillsVerified:true,
      reopened:{fills:[1,2].map(layer=>({parent:"plane"+layer,layer,count:1}))}};
    return {design,geometry,placement,text,preview,native:{tracks:[],vias:[]}};
  };
  const input=read(38);
  const planeReview=checkSavedCopper(input);
  assert.ok(planeReview.verified,JSON.stringify(planeReview));
  const report={scope:{nets:["GND","A"],parts:2,pads:2,pins:2},planeReview,quality:{blockers:[]},
    inputRecorded:true,counts:{pours:2,tracks:1,vias:0,pads:2},netMatch:true,nativePins:2,pinDifferences:[],
    missingParts:[],nativeDrc:"passed",regionsVerified:true,antennaConflicts:[],drcErrors:0,padErrors:{},
    placement:{placementMatches:true,components:2,pads:2},router:{success:true,failedNets:[],totalNetsCount:2,successNetsCount:2},
    copper:{mm:1,tracks:1,vias:0,byNet:{A:{tracks:1}}}};
  assert.deepEqual(assessRoute(report),[]);
  report.planeReview=checkSavedCopper(read(20));
  assert.equal(report.planeReview.verified,false);
  assert.ok(assessRoute(report).includes("requiresPostPourReview"));
  assert.ok(assessRoute(report).includes("copperCoverage"));
  input.text+=" ";
  assert.equal(checkSavedCopper(input).verified,false);
});


test("compact climate mounting geometry is part of fixed inventory and excludes copper",async()=>{
  const {design,geometry,placement}=fixture()
  Object.assign(design.board,{width:1600,height:1350})
  const {board,rules}=c3MmInput(design,geometry,placement)
  assert.equal(board.holes.length,4)
  assert.ok(board.holes.every(h=>h.drill===2.2&&h.plated===false))
  assert.equal(rules.keepouts.filter(k=>k.kind==="standoff").length,4)
  assert.equal(rules.copperKeepouts.length,5)
  const {scoringReference}=await import("./board-evaluation.mjs")
  const original=scoringReference(board,rules)
  board.holes.pop()
  assert.notDeepEqual(scoringReference(board,rules).inventory,original.inventory)
  assert.throws(()=>c3MmInput(design,geometry,placement,{constraints:{mountCentersMm:Array(4).fill([4,4])}}),/净空冲突/)
})

test('rotated native locating holes follow the component, with independent slot and via clearance',async()=>{
 const {geometry,routeZoneIssues}=await import('./path-search.mjs')
 const {design,geometry:g,placement}=fixture()
 g.nativeCopper={sha256:'test',gaps:[],locators:[{id:'h',ref:'J2',at:[10,20],diameter:20,line:9}]}
 const {board,rules}=c3MmInput(design,g,placement)
 const hole=rules.routeKeepouts.find(z=>z.kind==='locator')
 assert.ok(Math.abs(hole.x-80*.0254)<1e-8)
 assert.equal(hole.clearance,.3)
 const part=board.parts.find(p=>p.ref==='J2')
 part.angle=0
 const y=part.y+.508
 const b={...board,tracks:[{net:'S',layer:2,width:.254,x1:part.x-1,y1:y,x2:part.x+1,y2:y}],
  vias:[{x:.58,y:4,diameter:.6096,net:'S'}]}
 assert.deepEqual(routeZoneIssues(b,rules).map(i=>i.code),['viaEdge','routeKeepout'])
 const p={x:part.x-1,y,layer:2},q={x:part.x+1,y,layer:2}
 const clear=geometry({...board,parts:[part],pads:[]},{...rules,keepouts:[hole]},'S',p,q)
 assert.equal(clear(p,q,.254),false)
 assert.equal(clear(p,{x:.58,y:4,layer:2},.6096,true),false)
})

import test from "node:test";
import assert from "node:assert/strict";
import {compareRoutes,measureRoutes} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
const copper=measureRoutes('{"type":"LINE"}||{"netName":"A","layerId":2,"startX":0,"startY":0,"endX":300,"endY":400,"width":10}|');
const report={quality:{blockers:[],reviewCount:0},scope:{fingerprint:"x",nets:["A"],parts:2,pins:2,pads:2},inputRecorded:true,
  copper,counts:{pads:2,tracks:1,vias:0,pours:0},placement:{components:2,pads:2,placementMatches:true},
  router:{success:true,totalNetsCount:1,successNetsCount:1,failedNets:[]},netMatch:true,
  nativePins:2,pinDifferences:[],missingParts:[],nativeDrc:"passed",regionsVerified:true,
  antennaConflicts:[],drcErrors:0,padErrors:{},padWarnings:0,drcWarnings:0};
test("whole-board choice rejects shorter incomplete or unverified routes",()=>{
  assert.equal(copper.mm,12.7);
  const invalid=[{inputRecorded:false},{counts:{...report.counts,pours:1}},{regionsVerified:false},
    {padErrors:{TRACK_CLEAR:1}},{nativePins:1},{drcErrors:1},{copper:{...copper,byNet:{}}}]
    .map((change,i)=>({name:String(i),report:{...report,copper:{...copper,mm:1},...change}}));
  assert.equal(compareRoutes(invalid).prePourCandidate,null);
  const result=compareRoutes([...invalid,{name:"ok",report}]);
  assert.equal(result.prePourCandidate,"ok");
  assert.equal(result.productionEligible,false);
});
test("different baselines cannot compete",()=>{
  assert.throws(()=>compareRoutes([{report},{report:{...report,scope:{fingerprint:"y"}}}]),/Different/);
});

import {edgeGap,reviewCopper} from "../../resources/easyeda/skills/makermind-hardware/scripts/copper-review.mjs";
test("round track ends, crossings, layer filtering and six mil boundary",()=>{
  const a={a:[0,0],b:[10,0],width:4};
  assert.equal(edgeGap(a,{a:[5,-2],b:[5,2],width:6}),-5);
  assert.equal(edgeGap(a,{a:[13,4],b:[20,4],width:2}),2);
  const line=(netName,startY,layerId=1)=>'{"type":"LINE"}||'+JSON.stringify({
    netName,startY,endY:startY,startX:0,endX:10,layerId,width:4})+"|";
  const text=['{"type":"DOCHEAD"}||{"docType":"PCB"}|',line("A",0),line("B",10),line("A",1),line("C",0,2)].join("\n");
  const result=reviewCopper(text,{pcb:{components:{}}},[]);
  assert.equal(result.tracks,4);
  assert.deepEqual(result.conflicts.map(c=>c.gapMil),[5]);
  assert.equal(compareRoutes([{name:"gap",report:{...report,copperReview:result}}]).prePourCandidate,null);
});
test("embedded rect rotation explains a discrepancy without clearing the original error",()=>{
  const pad=(num,centerY)=>'{"type":"PAD"}||'+JSON.stringify({num,centerX:0,centerY,padAngle:90,
    defaultPad:{padType:"RECT",width:16,height:32}})+"|";
  const text=['{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"fp"}|',pad(1,0),pad(2,32)].join("\n");
  const native={pcb:{components:{u:{props:{Designator:"U2",Footprint:"fp"}}}}};
  const errors=[{kind:"INTRA",a:"U2.1",b:"U2.2",gap:0}];
  const [result]=reviewCopper(text,native,errors).intra;
  assert.equal(result.state,"disputed");
  assert.equal(result.originalMm,0);
  assert.equal(result.lowerMm,16*0.0254);
});

import {climateUsb} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
test("opposite USB imbalances across series resistors cannot cancel the warning",()=>{
  const leg=(mm,vias)=>({tracks:1,mm,vias});
  const byNet={DP:leg(10,2),DN:leg(8,0),USB_DP:leg(2,0),USB_DM:leg(4,2)};
  const pair=climateUsb({byNet});
  assert.equal(pair.deltaMm,0);
  assert.equal(pair.maxStageDeltaMm,2);
  assert.equal(pair.state,"warning");
  delete byNet.USB_DM;
  assert.equal(climateUsb({byNet}).state,"unverified");
  assert.equal(climateUsb({byNet}).deltaMm,undefined);
});
test("a geometry failure cannot win by shortening copper or dropping evidence",()=>{
  const quality={blockers:["longDiagonal"],reviewCount:0};
  const bad={name:"short",report:{...report,quality}};
  const missing={name:"missing",report:{...report,quality:undefined}};
  assert.equal(compareRoutes([missing]).prePourCandidate,null);
  assert.equal(compareRoutes([bad,missing]).prePourCandidate,null);
  const ok={name:"clean",report:{...report,quality:{blockers:[],reviewCount:1}}};
  assert.equal(compareRoutes([bad,ok]).prePourCandidate,"clean");
});

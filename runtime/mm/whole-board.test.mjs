import test from "node:test";
import assert from "node:assert/strict";
import {compareRoutes,measureRoutes} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";
const copper=measureRoutes('{"type":"LINE"}||{"netName":"A","layerId":2,"startX":0,"startY":0,"endX":300,"endY":400,"width":10}|');
const report={scope:{fingerprint:"x",nets:["A"],parts:2,pins:2,pads:2},inputRecorded:true,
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

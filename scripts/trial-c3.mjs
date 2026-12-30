import {join,resolve} from "node:path";
import {readFileSync,mkdtempSync,mkdirSync} from "node:fs";
import {placedInput} from "../runtime/mm/c3-independent-route.mjs";
import {routeInput} from "../runtime/mm/layout-score.mjs";
import {buildDesignConstraints,generateCandidates,evaluateCandidate,exportStrategyEvidence,repairCandidate} from "../runtime/mm/design-loop.mjs";
const base=resolve(process.argv[2]),read=k=>JSON.parse(readFileSync(join(base,k+".json")));
const design=read("design"),geometry=read("geometry"),source=read("placement");
const input=placedInput(join(base,"C3Climate.eprj3","pcb","PCB1.epcb2"),source.antennaKeepoutMil);
const {fingerprint}=buildDesignConstraints({input,board:design.board,clearanceMil:10});
const work=mkdtempSync(resolve("local-data/H7-trials-"));
console.log(work);
const candidates=generateCandidates(design,geometry);
const reports=[];
async function trialLayout({id,place,antennaKeepoutMil,board}){
 if(board.width!==design.board.width||board.height!==design.board.height)throw Error("Board outline changed");
 const trial=structuredClone(input);
 trial.ground_plane="GND";
 trial.keepouts_mm=[antennaKeepoutMil.map(v=>v*.0254)];
 for(const p of trial.pads){
  const [x,y,a]=source.place[p.designator],[u,v,b]=place[p.designator];
  if((a-b)%90)throw Error("Unsupported rotation");
  let dx=p.x_mm-x*.0254,dy=p.y_mm-y*.0254;
  for(let i=0;i<((b-a)%360+360)%360;i+=90){
   [dx,dy]=[-dy,dx];
   [p.width_mm,p.height_mm]=[p.height_mm,p.width_mm];
  }
  p.x_mm=u*.0254+dx;p.y_mm=v*.0254+dy;
 }
 const dir=join(work,id);mkdirSync(dir);
 const result=await routeInput(trial,dir,undefined,180000);
 if(!result.report?.signalOpens)throw Error(result.reason);
 const opens=Object.keys(result.report.signalOpens),shorts=result.report.shorts.length;
 const checks={locks:true,signalsConnected:opens.length===0,noShorts:shorts===0};
 const row={id,opens,shorts,checks,passes:result.search.passes.length};
 reports.push(row);console.log(row);return row;
}
const inspect=row=>({id:row.id,stage:"prePour",fingerprint,checks:row.checks,
 issues:row.opens.length?[{code:"layoutTrial"}]:[]});
const actions=Object.fromEntries(candidates.slice(1).map(c=>[c.id,()=>trialLayout(c)]));
const loop=await repairCandidate({candidate:await trialLayout(candidates[0]),inspect,actions,dir:work});
exportStrategyEvidence(join(work,"comparison.json"),{reports:reports.map(row=>({...row,rating:evaluateCandidate(inspect(row))})),loop});

import {readFileSync} from "node:fs";
import {join} from "node:path";
import {boardRevision,boardLocks,decideBoard,currentBoard} from "../runtime/mm/c3-revisions.mjs";
import {placeC3} from "../runtime/mm/c3-placement.mjs";
import {c3Option} from "../runtime/mm/c3-flow.mjs";
const state={mode:"auto",climateHistory:{versions:[]}};
const h=state.climateHistory,report=[];
for(const [i,dir] of process.argv.slice(2).entries()){
  const read=name=>JSON.parse(readFileSync(join(dir,name+".json")));
  const result=read("climate"),review=read("route-review");
  const previous=currentBoard(state);
  const text=i?"锁定屏幕和 USB，在右侧增加一个温度单位切换键":"桌面温湿度计";
  const option=c3Option(text,previous);
  const revision=boardRevision(h,{id:"v"+(i+1),base:previous?.id,locks:boardLocks(text,previous),option},result);
  if(!!revision.snapshot.parts.SW3!==option.unitKey||!!revision.snapshot.interfaces.key!==option.unitKey||
    !!revision.snapshot.openings.SW3!==option.unitKey)throw Error("Inconsistent switch configuration");
  if(previous){
    const locked=Object.fromEntries(revision.locks.map(ref=>[ref,previous.snapshot.poses[ref]]));
    const layout=placeC3(read("design"),read("geometry"),{...option,locked});
    for(const ref of [...revision.locks,"SW3"]){
      if(JSON.stringify(layout.place[ref])!==JSON.stringify(revision.snapshot.poses[ref]))throw Error("Unexpected placement "+ref);
    }
  }
  h.versions.push(revision);
  h.current??=revision.id;
  report.push({text,locks:revision.locks,diff:revision.diff,conflicts:revision.conflicts,summary:result.summary,
    parts:review.placement.components,pins:review.nativePins,nets:review.router.successNetsCount,
    key:revision.snapshot.poses.SW3,screen:revision.snapshot.poses.J1,usb:revision.snapshot.poses.J2,
    firmware:result.firmware.artifact,openings:result.shell.openings.length,step:result.shell.stepReadback,
    drc:review.drcErrors,padErrors:review.padErrors,productionEligible:revision.productionEligible});
}
const sequence=[h.current];
decideBoard(state,"v2","accept");
sequence.push(h.current);
decideBoard(state,"v1","restore");
sequence.push(h.current);
console.log(JSON.stringify({report,sequence},null,2));

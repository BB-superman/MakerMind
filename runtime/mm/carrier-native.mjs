import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {existsSync,readFileSync,writeFileSync} from "node:fs";

export function nativeOutcome(work,error){
  const read=name=>existsSync(join(work,name))?JSON.parse(readFileSync(join(work,name),"utf8")):null;
  const review=read("pour-review.json");
  const initial=read("before-sync.json");
  if(review?.verified && !error && existsSync(join(work,"candidate.eprj3","pcb","PCB1.epcb2"))){
    return {status:"verified",summary:"顶层 GND 铺铜重开通过，原生 DRC 0 项，双端网表一致",evidence:"pour-review.json"};
  }
  const failed=!!(review||initial?.nativeState==="failed"||initial?.parts?.length||initial?.pins?.length);
  const reason=review?.after?.violations?.[0]?.errorType||
    (review?"铜面或网表复核未通过":String(error?.stderr||error?.message||"未完成").split(/\r?\n/).find(s=>s.includes("Error:"))||"客户端或原生工具不可用");
  return {status:failed?"failed":"unavailable",summary:"未采用铺铜副本 · "+reason.slice(0,250),
    evidence:review?"pour-review.json":initial?"before-sync.json":"native-status.json"};
}

export async function finishCarrier(service,work){
  const worker=fileURLToPath(new URL("./native-pour-worker.mjs",import.meta.url));
  let failure;
  try{
    await promisify(execFile)(service.nodeExecutable,[worker,work,service.skillRoot()],
      {windowsHide:true,timeout:240000,cwd:work});
  }catch(error){failure=error}
  const result=nativeOutcome(work,failure);
  writeFileSync(join(work,"native-status.json"),JSON.stringify(result,null,2));
  return result;
}

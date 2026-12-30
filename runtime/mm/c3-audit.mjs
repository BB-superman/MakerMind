import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync,constants,renameSync} from "node:fs";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
import {climateSpec} from "./c3-firmware.mjs";
import {compareNative,isolatedGroundPads} from "./native-netdiff.mjs";
import {reviewPassiveBindings} from "./c3-placement.mjs";
import {padSummary} from "./c3-escape-review.mjs";

const digest=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const json=file=>JSON.parse(readFileSync(file,"utf8"));
const save=(file,value)=>{
  writeFileSync(file+".tmp",JSON.stringify(value,null,2));
  renameSync(file+".tmp",file);
};
const status=pass=>pass?"passed":"failed";

export function auditBoard(v,result){
  const dir=dirname(v.candidatePath);
  const checks=[],evidence={},invalid=new Set();
  function source(name,file=join(dir,name)){
    if(!existsSync(file))return;
    evidence[name]=digest(file);
    if(name.endsWith(".json")){try{return json(file)}catch{invalid.add(name);return}}
    return file;
  }
  const add=(id,tool,state,message,...files)=>{
    const changed=files.filter(f=>invalid.has(f)||(v.audit?.baseline?.[f]&&v.audit.baseline[f]!==evidence[f]));
    if(changed.length){
      state="failed";
      message+="，证据缺失或变更 "+changed.join("、");
    }
    checks.push({id,tool,state,message,evidence:files.filter(f=>evidence[f])});
  };
  const review=source("route-review.json"),native=source("native-placement.json");
  const sch=result.schematic&&source("verification.json",join(result.schematic,"verification.json"));
  const shell=source("shell-status.json"),fw=source("firmware/status.json");
  const design=source("design.json"),input=source("route-input.json");
  const bin=source("firmware/firmware.bin"),header=source("firmware/include/climate_mapping.h");
  const pcb="C3Climate.eprj3/pcb/PCB1.epcb2",step="enclosure/enclosure.step";
  source(pcb);source(step);
  const options=v.option;
  if(options.passives?.length){
    const rows=design&&native?.placement?reviewPassiveBindings(design,native):[];
    const failed=options.passives.filter(p=>!rows.some(r=>r.ref===p.ref&&r.code===p.code&&
      r.mpn===p.mpn&&p.packageName===p.ref[0]+r.size&&!r.issues.length));
    const extra=rows.filter(r=>!options.passives.some(p=>p.ref===r.ref));
    const refs=[...failed,...extra].map(p=>p.ref);
    add("passiveBindings","嘉立创 V4",status(!refs.length),
      refs.length?"阻容选型与工程回读不一致或缺失 "+refs.join("、"):
        "原理图、PCB 和焊盘网络与选型一致，共 "+rows.length+" 个阻容",
      "design.json","native-placement.json");
  }
  const key=!!design?.parts.some(p=>p.id==="SW3");
  const keyHole=shell?.openings?.some(o=>o.id==="SW3"&&o.matched);
  const requested=key===options.unitKey&&key===keyHole&&key===!!fw?.interfaces?.key&&
    (!key||(options.side==="left"?v.snapshot.poses.SW3?.[0]<design.board.width/2:v.snapshot.poses.SW3?.[0]>design.board.width/2))&&
    fw?.interfaces?.ports?.[1].address===options.address&&fw?.interfaces?.ports?.[2].address===options.displayAddress;
  add("requirements","MakerMind",status(requested),"温标键、方向、开孔及 I²C 地址","design.json","shell-status.json","firmware/status.json");
  add("locks","MakerMind",status(!v.conflicts.length),v.conflicts.join("，")||"锁定位号 "+(v.locks.join("、")||"无"),"native-placement.json");
  add("schematic","EDA ERC / DRC",sch?status(sch.verified&&sch.schDrc.passed&&sch.check.match):"unverified",
    sch?"原理图回读 "+sch.check.pins+" 脚":"缺少原理图回读报告","verification.json");
  const warnings=sch?.schDrc?.violations?.filter(x=>x.type==="warn")??[];
  add("parts","EDA DRC",warnings.length?"warning":"unverified",warnings.map(x=>x.rule).join("、")||"选型与封装仍需核实","verification.json");
  const diff=native&&compareNative(native.sch,native.pcb,native.check);
  add("netlist","EDA V4",status(diff&&review?.netMatch&&!diff.parts.length&&!diff.pins.length&&diff.matchedPins===review.scope.pins),
    "匹配引脚 "+(diff?.matchedPins??"未知"),"native-placement.json","route-review.json");
  const groundPads=native?isolatedGroundPads(native):[];
  add("pcb","EDA V4",status(review?.inputRecorded&&input?.fingerprint===review.scope.fingerprint&&
    native?.check.state==="passed"&&review.placement.placementMatches&&review.router.success&&
    review.router.successNetsCount===review.scope.nets.length&&evidence[pcb]===v.snapshot.pcb),
    "原生 DRC "+(native?.check.state??"未知")+"，完成网络 "+(review?.router.successNetsCount??"未知")+(groundPads.length?"，未连接的地焊盘 "+groundPads.join("、"):""),pcb,"route-input.json","route-review.json","native-placement.json");
  add("antenna","MakerMind",status(review?.regionsVerified&&review.antennaConflicts.length===0),
    "天线预留区走线与过孔冲突 "+(review?.antennaConflicts.length??"未知"),"route-review.json");
  const copper=review?.copperReview;
  if(review?.padReview?.findings.length)
    add("padEnvelope","嘉立创 V4 / MakerMind","warning",padSummary(review.padReview),pcb,"route-review.json");
  const gapOK=copper&&copper.tracks===review.counts.tracks&&!copper.conflicts.length;
  const worst=copper?.conflicts.reduce((a,b)=>!a||b.gapMil<a.gapMil?b:a,null);
  const details=copper?"，走线复核 "+copper.tracks+"/"+review.counts.tracks+
    "，封装间距争议 "+copper.intra.filter(p=>p.state==="disputed").length+
    (worst?"，最小异网间距 "+worst.lines.map(l=>l.net).join(" / ")+" "+worst.gapMil.toFixed(3)+" mil":""):"，缺独立线距复核";
  add("spacing","drc.js / padcheck.js / MakerMind",status(review?.drcErrors===0&&!Object.keys(review.padErrors).length&&gapOK),
    "独立 DRC "+(review?.drcErrors??"未知")+"，焊盘及走线 "+JSON.stringify(review?.padErrors??null)+details+
    (review?.endpointClearance?"，固定焊盘中心受限 "+review.endpointClearance.anchored.length+"/"+review.endpointClearance.pairs+" 对":""),"route-review.json");
  const pair=review?.usbPair;
  const complete=Number.isFinite(pair?.maxStageDeltaMm)&&Number.isFinite(pair?.deltaMm);
  add("usbPair","MakerMind",complete&&pair.state==="warning"?"warning":"unverified",
    complete?"USB 正负线平面铜长差 "+Math.abs(pair.deltaMm).toFixed(3)+" mm，分段最大差 "+
      pair.maxStageDeltaMm.toFixed(3)+" mm，过孔 "+pair.positiveVias+"/"+pair.negativeVias+
      "，含支路，阻抗、时延及回流待核实":"缺少 USB 差分分段测量",pcb,"route-review.json");
  const pour=source("pour-candidate.json");
  const copperMessage=pour?.report?.fillsVerified?"独立副本已重开核对双层 GND，未采用，回流未验证":
    pour?.error|| (review?.counts.pours?"需复核铺铜及回流":"基线未铺铜");
  add("copper","MakerMind","unverified",copperMessage,"route-review.json","pour-candidate.json");
  const simFile="interface-spice.json",sim=source(simFile);
  const inputs=["design.json","native-placement.json",pcb];
  const matches=sim&&inputs.every(file=>evidence[file]&&sim.inputs?.[file]===evidence[file]);
  const samples=Array.isArray(sim?.cases)?sim.cases:[];
  const covered=["EN:0","SDA:50","SDA:100","SDA:200","SCL:50","SCL:100","SCL:200"].every(key=>
    samples.some(c=>c.net+":"+c.assumedBusPf===key&&c.status==="passed"&&c.netlistSha256&&Number.isFinite(c.measured?.vout)&&c.measured.rise3070>0));
  const rises=samples.filter(c=>c.net==="SDA"||c.net==="SCL").map(c=>c.measured?.rise3070*1e9);
  add("simulation","ngspice",sim&&!matches?"failed":"unverified",
    !sim?"本版本无仿真证据":!matches?"仿真输入与当前工程不一致":
    covered&&sim.status==="partial"?"EN、SDA、SCL 共 7 组无源阶跃已复核，假设 50～200 pF 总线负载，30%～70% 上升时间 "+Math.round(Math.min(...rises))+"～"+Math.round(Math.max(...rises))+" ns，整板未验证":
    "接口仿真未完成，"+(sim.error||"缺少测量数据"),simFile,...inputs);
  add("shell","OpenCascade",status(shell?.stepReadback&&shell.boardEnvelope?.passed&&shell.frontPort?.passed&&
    evidence[step]===v.snapshot.step&&shell.openings.every(o=>o.matched)),"板体、USB 开孔与上盖孔位",step,"shell-status.json");
  const bodies=shell?.componentEnvelopes;
  const clashes=bodies?.items.filter(c=>!c.passed).map(c=>c.ref)??[];
  if(bodies){
    const lower="enclosure/lower-shell.step",lid="enclosure/lid.step";
    source(lower);source(lid);source("cad-job.json");
    add("componentEnvelopes","OpenCascade",status(bodies.passed&&!clashes.length&&bodies.items.length&&
      evidence[lower]&&evidence[lid]&&evidence["cad-job.json"]&&native),
      "已检查 "+bodies.items.length+" 个顶面器件包络与上下壳"+(clashes.length?"，干涉 "+clashes.join("、"):""),
      "shell-status.json","native-placement.json","cad-job.json",lower,lid);
  }
  const tails=shell?.pinTails;
  if(tails){
    const lower="enclosure/lower-shell.step";
    const blocked=tails.items.filter(p=>!p.passed).map(p=>p.ref+"."+p.pin);
    add("pinTails","OpenCascade",status(tails.passed&&!blocked.length&&tails.items.length===4&&
      evidence[lower]&&evidence["cad-job.json"]&&native),
      "排针板下针脚 "+tails.items.length+" 根"+(blocked.length?"，干涉 "+blocked.join("、"):
        "，距底板最小 "+Math.min(...tails.items.map(p=>p.clearanceMm))+" mm"),
      "shell-status.json","native-placement.json","cad-job.json",lower);
  }
  const caps=shell?.keycaps;
  if(caps){
    const capFiles=["enclosure/keycaps.step","enclosure/keycaps.stl"];
    for(const file of capFiles)source(file);
    const coverage=shell.keyAccess?.length===caps.items.length&&shell.keyAccess.every(a=>
      caps.items.some(c=>c.ref===a.ref&&c.passed));
    const verified=caps.passed&&coverage&&caps.items.length&&capFiles.every(file=>evidence[file])&&
      evidence["enclosure/lid.step"]&&evidence["cad-job.json"]&&native;
    add("keycaps","OpenCascade",status(verified),"键帽与导向套 "+caps.items.length+" 组，"+
      (verified?"最小径向间隙 "+Math.min(...caps.items.map(c=>c.radialMm)).toFixed(2)+" mm，已核对止退与轴向行程":"几何或回读证据未通过"),
      "shell-status.json","native-placement.json","cad-job.json","enclosure/lid.step","enclosure/lower-shell.step",...capFiles);
  }
  const usb=shell?.usbAccess;
  if(usb)add("usbAccess","OpenCascade",status(usb.passed&&evidence[pcb]&&native&&evidence["cad-job.json"]&&
    evidence["enclosure/lower-shell.step"]&&evidence["enclosure/lid.step"]),
    usb.cable+" 包胶扫掠，定位孔至板边偏差 "+usb.edgeErrorMm+" mm，板边余量 "+usb.boardGapMm+
    " mm，壳体交叠 "+(usb.wallMm3+usb.lidMm3).toFixed(3)+" mm³，PCB 交叠 "+usb.pcbMm3.toFixed(3)+" mm³",
    "shell-status.json",pcb,"native-placement.json","cad-job.json","enclosure/lower-shell.step","enclosure/lid.step");
  const actuator=shell?.keyAccess?.find(a=>!a.capVerified);
  add("assembly","MakerMind",clashes.length||tails?.passed===false||caps?.passed===false||usb?.passed===false?"failed":"unverified",
    "缺少高度的器件 "+(shell?.missingHeights?.length??"未知")+
    (shell?.uncheckedEnvelopes?.length?"，未检查包络 "+shell.uncheckedEnvelopes.join("、"):"")+
    (usb?.passed===false?"，USB-C 插入空间未通过":"")+
    (actuator?"，按键低于上盖外表面 "+actuator.recessMm.join("～")+" mm，键帽机构待验证":caps?"，键帽斜压和回弹待实测":""),"shell-status.json");
  let mapping=false;
  try{mapping=!!header&&evidence["firmware/include/climate_mapping.h"]===v.snapshot.firmware&&
    JSON.stringify(climateSpec(native,options.displayAddress))===JSON.stringify(fw.interfaces)}catch{}
  add("mapping","MakerMind",status(mapping),"原理图、PCB、焊盘和固件接口","native-placement.json","firmware/include/climate_mapping.h","firmware/status.json");
  add("firmware","PlatformIO",status(bin&&fw?.compile==="passed"&&fw.artifact.sha256===result.firmware.artifact.sha256&&
    evidence["firmware/firmware.bin"]===fw.artifact.sha256),"编译状态与镜像 SHA-256","firmware/status.json","firmware/firmware.bin");
  add("delivery","MakerMind","unverified","未核实完整交付包和制造条件");
  const counts={};
  for(const c of checks)counts[c.state]=(counts[c.state]??0)+1;
  return {schemaVersion:1,versionId:v.id,version:v.version,planId:v.planId,options,checks,counts,evidence,productionEligible:false};
}

export function recordAudit(v,result){
  const report=auditBoard(v,result);
  const root=dirname(v.candidatePath);
  const file=join(root,"version-audit.json");
  save(file,report);
  return {counts:report.counts,checks:report.checks,hash:digest(file),baseline:v.audit?.baseline??report.evidence};
}

// A missing export can be recovered only from the exact compiled image of this version.
export function repairImage(v,result,copy=copyFileSync){
  const dir=dirname(v.candidatePath),target=join(dir,"firmware","firmware.bin");
  const src=join(dir,"firmware",".pio","build","thermometer","firmware.bin");
  const root=join(dir,"repairs","firmware"),ledger=join(root,"attempts.json");
  const expected=result.firmware?.artifact?.sha256;
  if(existsSync(target)||!expected)return {applied:false,reason:"已有文件不覆盖，或缺少原始指纹"};
  mkdirSync(root,{recursive:true});
  const attempts=existsSync(ledger)?json(ledger):[];
  while(attempts.length<3){
    const n=attempts.length+1,folder=join(root,String(n));
    mkdirSync(folder,{recursive:true});
    const before=auditBoard(v,result);
    save(join(folder,"before.json"),before);
    const attempt={attempt:n,versionId:v.id,checkpoint:"firmware/"+n,applied:false};
    attempts.push(attempt);
    save(ledger,attempts);
    try{
      if(!before.checks.some(c=>c.id==="mapping"&&c.state==="passed")||
        !existsSync(src)||digest(src)!==expected||json(join(dir,"firmware/status.json")).artifact.sha256!==expected)
        throw Error("缺少同版本编译缓存或接口、镜像指纹不匹配");
      const staged=join(folder,"firmware.bin");
      copy(src,staged,constants.COPYFILE_EXCL);
      if(digest(staged)!==expected)throw Error("暂存镜像校验失败");
      copyFileSync(staged,target,constants.COPYFILE_EXCL);
      const after=auditBoard(v,result);
      save(join(folder,"after.json"),after);
      attempt.applied=after.checks.find(c=>c.id==="firmware").state==="passed";
    }catch(e){attempt.error=e.message}
    save(ledger,attempts);
    if(attempt.applied||existsSync(target)||!existsSync(src)||attempt.error?.includes("指纹不匹配"))break;
  }
  return {applied:!!attempts.at(-1)?.applied&&existsSync(target),attempts};
}

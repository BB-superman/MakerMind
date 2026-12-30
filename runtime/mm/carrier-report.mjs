import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {join,dirname,basename} from "node:path";
const html=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const csv=s=>'"'+String(s).replaceAll('"','""')+'"';

export function carrierReport(revision,text){
  const root=dirname(revision.candidatePath);
  const read=f=>existsSync(join(root,f))?JSON.parse(readFileSync(join(root,f),"utf8")):null;
  const save=(f,v)=>writeFileSync(join(root,f),v);
  const r=read("build-report.json"),cad=read("enclosure/result.json"),fw=read("firmware/status.json");
  const native=read("native-status.json");
  const pour=native?.status==="verified"?read("pour-review.json"):null;
  const drc=pour?.local??r.drc;
  const {spec,notes}=read("interfaces.json");
  const rows=r.bom.map(p=>[p.ref,p.device||({R:"电阻",C:"电容"}[p.ref[0]]??"未知"),p.device==="I2C_PORT"?"4P":p.value,p.footprint,p.lcsc||"未知",1,"未知"]);
  for(const p of spec.ports)rows.push([p.id+" 外接",p.module,"模块","待确认","未知",1,"未知"]);
  const headings=["位号","器件","规格","封装","商城料号","数量","单价"];
  save("BOM.csv","\uFEFF"+[headings,...rows].map(row=>row.map(csv).join(",")).join("\r\n"));
  const checks=[
    ["原理图 ERC",r.erc?.errors?.length===0?"通过":"待复核","build-report.json"],
    ["原理图与 PCB 网表",(pour?.net??r.netcheck)?.match?"一致":"待复核",pour?"pour-review.json":"build-report.json"],
    ["本地布线检查",drc.errors+" 错误 / "+drc.warnings+" 警告，布线阶段飞线 "+r.pcb.rats,pour?"pour-review.json":"build-report.json"],
    ["焊盘与器件重叠",read("pad-check.json")?.summary??"未执行","pad-check.json"],
    ...(native?[["原生铺铜与重开复核",native.summary,native.evidence]]:[]),
    ["铺铜前几何预检",read("copper-check.json")?.summary??"未执行","copper-check.json"],
    ...(read("repair.json")?[["断网自动修复",read("repair.json").summary,"repair.json"]]:[]),
    ["布线评分",read("layout-score.json")?.cost_score?.total??"未执行","layout-score.json"],
    ["STEP 尺寸与开孔",cad?.passed?"回读通过":"待复核","enclosure/result.json"],
    ["固件源码",fw?.generated?"已生成":"未生成","firmware/status.json"],
    ["编译、烧录、上板测试","未执行","firmware/status.json"],
    ["在线 EDA 与制造检查","未完成",""],
    ["装配、外接模块及高度","未验证",""]
  ];
  save("verification.json",JSON.stringify({id:revision.id,version:revision.version,requirements:text,
    createdAt:new Date().toISOString(),productionEligible:false,checks,native,findings:drc.findings},null,2));
  const link=(file,title)=>file&&existsSync(join(root,file))?'<a href="'+file+'">'+html(title)+'</a>':html(title);
  const list=lines=>lines.map(line=>'<li>'+html(line)+'</li>').join("");
  save("index.html",`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>温湿度计 · V${revision.version}</title>
<style>body{background:#f1f5f4;color:#143133;font:16px/1.7 system-ui;max-width:960px;margin:4em auto;padding:0 4%}section{background:white;padding:1em 1.6em;border-radius:14px;margin:1em 0;overflow:auto}a{color:#006861;margin-right:16px}table{border-collapse:collapse;width:100%}td,th{padding:8px;text-align:left;border-bottom:1px solid #dde6e4}b{color:#943c15}h2{font-size:18px}</style>
<header>MakerMind / V${revision.version}<h1>温湿度计转接板</h1><b>开发样件 · 禁止生产发布</b><p>${html(text)}</p></header>
<section><h2>设计文件</h2>${[[basename(revision.candidatePath)+"/","EDA 工程"],["接线说明.txt","接线说明"],["enclosure/enclosure.step","装配 STEP"],["enclosure/lower-shell.stl","底壳"],["enclosure/lid.stl","上盖"],["firmware/","固件"],["verification.json","检查记录"]].map(a=>link(...a)).join("")}
<p>${r.pcb.parts} 个板载器件 · ${r.pcb.tracks} 段走线 · ${drc.counts.pours} 处铺铜</p>
${revision.base?"变更项目 "+html(revision.diff.join("、")||"无"):"初始版本"}<ul>${list(revision.conflicts)}</ul></section>
<section><h2>检查与证据</h2><table>${checks.map(([key,value,file])=>'<tr><td>'+link(file,key)+'</td><td>'+html(value)+'</td></tr>').join("")}</table><ul>${list(drc.findings.map(f=>f.code+" "+f.msg))}</ul></section>
<section><h2>物料 · 总价未知</h2>${link("BOM.csv","下载 BOM")}<table>${[headings,...rows].map(row=>"<tr>"+row.map(v=>"<td>"+html(v)+"</td>").join("")+"</tr>").join("")}</table></section>
<section><h2>装配说明与限制</h2><ul>${list(notes)}</ul></section></html>`);
}

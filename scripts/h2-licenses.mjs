import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import "./hardware-stage.mjs";
const read=name=>JSON.parse(readFileSync("docs/reports/"+name+".json"));
const sources=Object.values(read("h2-pins")).flat().filter(s=>"SA".includes(s.grade));
assert.equal(sources.length,39);
const report=sources.map(({repo,commit,path})=>{
 const tree=JSON.parse(gunzipSync(readFileSync("local-data/h1-cache/"+repo.replace("/","--")+".json.gz")));
 assert(tree.sha===commit&&!tree.truncated);
 const file=tree.tree.find(x=>x.type==="blob"&&(/^license(\.md)?$/i.test(x.path)||
   (x.path==="lceda-pcb/LICENSE"&&path.startsWith("lceda-pcb/"))));
 const base={repo,commit,path};
 if(!file)return {...base,license:"未定位适用的许可文件",reuse:"仅研究方法，暂缓复制分发，需补授权依据"};
 const bytes=gunzipSync(readFileSync("local-data/h2-text/"+file.sha));
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),file.sha);
 const doc=bytes.toString().trim();
 let license,reuse;
 if(doc.startsWith("MIT License")&&doc.includes("Permission is hereby granted")&&doc.includes("copyright notice")){
  license="MIT";reuse="复用前核对文件头和外部依赖，保留版权与许可全文";
 }else if(doc.startsWith("Apache License")&&doc.includes("Version 2.0")){
  license="Apache-2.0";reuse="核实文件范围、NOTICE、许可和修改说明";
 }else if(doc.startsWith("GNU GENERAL PUBLIC LICENSE")){
  license="GPL-3.0";reuse="隔离研究方法，分发兼容性待核";
 }else if(doc.startsWith("MIT + No Capture")){
  license="MITNC-1.1";reuse="附加限制，暂缓代码复用";
 }else if(doc.includes("非商业协作许可")){
  license="非商业协作许可 1.0";reuse="仅研究方法，不纳入默认分发";
 }else if(doc.includes("CC BY 4.0")&&doc.includes("scripts in this repository are licensed under the MIT License")){
  license="脚本 MIT，文档及 rules/*.json CC BY 4.0";reuse="分开核对脚本许可与资料署名要求";
 }else throw Error(repo+" unknown text");
 return {...base,license,reuse,licenseFile:file.path,blob:file.sha,url:"https://github.com/"+repo+"/blob/"+commit+"/"+file.path};
});
console.log(Object.entries(Object.groupBy(report,x=>x.license)).map(([k,v])=>[k,v.length]));
writeFileSync("docs/reports/h2-licenses.json",JSON.stringify(report,null,2)+"\n");

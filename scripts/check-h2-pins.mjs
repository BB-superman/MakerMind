import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {readdirSync,statSync,readFileSync,existsSync,writeFileSync} from "node:fs";
import {gunzipSync,gzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import "./hardware-stage.mjs";
const read=k=>JSON.parse(readFileSync("docs/reports/"+k+".json"));
const {sources}=read("h3-database"),pins=read("h1-trees");
const blobs=new Map(),root="local-data/h2-text/";
for(const s of sources){
 const pin=pins.find(x=>x.repo===s.repo);
 assert(pin.commit===s.commit&&s.url.includes("/blob/"+pin.commit+"/"),s.repo);
 const tree=JSON.parse(gunzipSync(readFileSync("local-data/h1-cache/"+s.repo.replace("/","--")+".json.gz")));
 assert(tree.sha===pin.commit&&!tree.truncated);
 const [path,range]=decodeURIComponent(s.url.split("/blob/"+pin.commit+"/")[1]).split("#");
 const f=tree.tree.find(x=>x.path===path&&x.type==="blob");
 assert(f,s.repo+" "+path);
 if(!blobs.has(f.sha))blobs.set(f.sha,[]);
 blobs.get(f.sha).push({repo:s.repo,commit:s.commit,path,range,grade:s.grade});
}
// First reuse prior review downloads, even when their cache keys were URLs.
for(const dir of ["local-data/h1-a/","local-data/h1-b/"]){
 if(!existsSync(dir))continue;
 for(const file of readdirSync(dir,{recursive:true})){
  const path=dir+file;if(!statSync(path).isFile())continue;
  let b=readFileSync(path);
  if(path.endsWith(".json")){
   try{const a=JSON.parse(b);const body=Array.isArray(a)?a[1]:a.text;if(typeof body!=="string")continue;b=Buffer.from(body)}catch{continue}
  }
  for(const algo of ["sha1","sha256"]){const sha=createHash(algo).update("blob "+b.length+"\0").update(b).digest("hex");
  if(blobs.has(sha)&&!existsSync(root+sha))writeFileSync(root+sha,gzipSync(b));}
 }
}
const tasks=Array.from(blobs);
let cursor=0,verified=0;
async function worker(){
 while(cursor<tasks.length){
  const [sha,refs]=tasks[cursor++],file=root+sha;
  let bytes;
  if(existsSync(file))bytes=gunzipSync(readFileSync(file));
  else if(process.env.MM_FETCH_PINNED==="1"){
   const {repo,commit,path}=refs[0];
   try{
    if(process.env.MM_BLOB_API){
     bytes=(await promisify(execFile)("gh",["api","-H","Accept: application/vnd.github.raw+json","repos/"+repo+"/git/blobs/"+sha],{encoding:"buffer",timeout:30000,maxBuffer:16*1024*1024})).stdout;
    }else{
    const r=await fetch("https://raw.githubusercontent.com/"+repo+"/"+commit+"/"+path.split("/").map(encodeURIComponent).join("/"),{signal:AbortSignal.timeout(18000)});
    if(!r.ok)throw Error("HTTP "+r.status);
    bytes=Buffer.from(await r.arrayBuffer());}
   }catch(e){console.error(repo,e.message);continue}
  }else continue;
  assert.equal(createHash(sha.length===64?"sha256":"sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),sha);
  if(!existsSync(file))writeFileSync(file,gzipSync(bytes));
  const lines=bytes.toString().split(/\r?\n/);
  for(const r of refs){
   if(r.range){
    const m=/^L(\d+)(?:-L(\d+))?$/.exec(r.range);
    assert(m&&+m[1]>0&&+(m[2]||m[1])<=lines.length&&+(m[2]||m[1])>=+m[1],r.repo);
   }
   verified++;
  }
 }
}
await Promise.all(Array.from({length:5},worker));
console.log({sources:sources.length,unique:tasks.length,verified});
if(verified!==301)process.exitCode=1;
else writeFileSync("docs/reports/h2-pins.json",JSON.stringify(Object.fromEntries(tasks),null,2)+"\n");

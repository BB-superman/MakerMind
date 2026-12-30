import "./hardware-stage.mjs";
import {readFileSync,existsSync,writeFileSync} from "node:fs";
import {gunzipSync,gzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const read=k=>JSON.parse(readFileSync("docs/reports/h2-"+k+".json"));
const licenses=new Map(read("licenses").map(s=>[s.repo,s]));
const blobs=new Set(),remaining=new Set(licenses.keys());
let citations=0;
for(const suffix of ["a","b","c"]){
 if(!existsSync("docs/reports/h2-chain-"+suffix+".json"))continue;
 const expected=new Set(read("depth-"+suffix).map(s=>s.repo));
 for(const item of read("chain-"+suffix)){
  const {repo,files}=item;
  assert(expected.delete(repo)&&remaining.delete(repo),repo);
  for(const field of ["input","chain","parameters","algorithm","limits","tests","output","gaps","reuse"])
   assert(typeof item[field]==="string"&&item[field].trim(),repo+" "+field);
  assert(files.length&&Array.isArray(item.unverified),repo);
  const {commit,path:entry}=licenses.get(repo);
  const tree=JSON.parse(gunzipSync(readFileSync("local-data/h1-cache/"+repo.replace("/","--")+".json.gz")));
  assert(tree.sha===commit&&!tree.truncated&&files.some(f=>f.path===entry),repo+" pinned entry");
  for(const {path,blob,lines} of files){
   assert(tree.tree.some(f=>f.type==="blob"&&f.path===path&&f.sha===blob),repo+" "+path);
   const file="local-data/h2-text/"+blob;
   const b=existsSync(file)?gunzipSync(readFileSync(file)):
    process.env.MM_FETCH_PINNED==="1"?execFileSync("gh",["api","-H","Accept: application/vnd.github.raw+json","repos/"+repo+"/git/blobs/"+blob],{timeout:30000,maxBuffer:8000000}):null;
   assert(b,repo+" missing "+path);
   assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),blob);
   if(!existsSync(file))writeFileSync(file,gzipSync(b));
   const m=/^L(\d+)-L(\d+)$/.exec(lines),text=b.toString().split(/\r?\n/);
   assert(m&&+m[1]>0&&+m[2]>=+m[1]&&+m[2]<=text.length&&text.slice(+m[1]-1,+m[2]).join("").trim(),repo+" "+path+" "+lines);
   blobs.add(blob);citations++;
  }
 }
 assert.equal(expected.size,0);
}
console.log({sources:licenses.size-remaining.size,citations,objects:blobs.size,remaining:remaining.size});
if(remaining.size)process.exitCode=1;

import fs from "node:fs";
const queries=["easyeda skill","lceda skill","jlceda skill","PCB layout skill","PCB review skill","嘉立创 skill","立创EDA skill","pcb routing skill","schematic review skill","hardware design skill PCB"];
const file="docs/reports/120-discovery.json";
const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)): {pages:{},repos:{}};
for(let pass=1;pass<=10;pass++)for(const q of queries){
  const k=q+"#"+pass;
  if(state.pages[k]?.ok||pass>1&&!(state.pages[q+"#1"]?.total>(pass-1)*100))continue;
  try{
    const url="https://api.github.com/search/repositories?q="+encodeURIComponent(q)+"&per_page=100&page="+pass;
    const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error("HTTP "+response.status+" reset "+response.headers.get("x-ratelimit-reset"));
    const {items,total_count,incomplete_results}=await response.json();
    for(const i of items){
      const row=state.repos[i.full_name]??={branch:i.default_branch,license:i.license?.spdx_id??null,archived:i.archived,fork:i.fork,queries:[]};
      if(!row.queries.includes(q))row.queries.push(q);
    }
    state.pages[k]={ok:!incomplete_results,total:total_count,count:items.length};
  }catch(e){state.pages[k]={ok:false,error:e.message}}
  console.log(k,state.pages[k],Object.keys(state.repos).length);
  fs.writeFileSync(file,JSON.stringify(state,null,2));
  await new Promise(r=>setTimeout(r,6500));
}


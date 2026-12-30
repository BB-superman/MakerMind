import {previewOnlineParts,queryCandidates} from "./online-parts.mjs";
import {quoteBom} from "./c3-cost.mjs";

// Screening for the 3.3 V / 5 V climate board only. No substitution in the design.
function suitable(part,c){
  if(!c.name||c.name.endsWith("_"+c.code)||/停产|淘汰|obsolete|discontinued/i.test(c.description))return false;
  const tolerance=Number(c.description.match(/±([\d.]+)%/)?.[1]);
  if(part.symbol==="CAP")return tolerance<=20&&Number(c.description.match(/(?:^|\s)([\d.]+)V(?:\s|$)/)?.[1])>=10;
  return tolerance<=(part.value==="22"?5:1)&&Number(c.description.match(/(?:^|\s)([\d.]+)mW(?:\s|$)/)?.[1])>=100;
}

export async function selectPassives(design,lookup,signal){
  const parts=design.parts.filter(p=>!p.lcsc&&["RES","CAP"].includes(p.symbol));
  const suggestions=[],missing=[];
  if(!parts.length)return {suggestions,missing};
  let items;
  try{({items}=await previewOnlineParts(parts,lookup,signal))}
  catch(error){
    signal?.throwIfAborted();
    return {suggestions,missing:parts.map(p=>p.id),error:"全在线库暂不可用，未取得阻容建议。"+error.message};
  }
  // Report 43: previous cloud RC assembly. Look these up again before reuse.
  const preferred={"R0603:10k":"C25804","C0603:100nF":"C14663"};
  const key=p=>preferred[p.footprint+":"+p.value];
  const codes=[...new Set(parts.map(key).filter(Boolean))];
  let extra=[];
  if(codes.length){
    try{extra=await lookup("return await ("+queryCandidates.toString()+")(eda,__CLI__.args.keywords)",{keywords:codes})}
    catch{extra=[]}
    signal?.throwIfAborted();
  }
  for(const [i,p] of parts.entries()){
    const candidates=(items[i].candidates??[]).filter(c=>suitable(p,c));
    const known=extra?.[codes.indexOf(key(p))]?.find(c=>c.code===key(p)&&c.packageName===p.footprint&&
      c.supplierPackage==="0603"&&String(c.description).split(/\s+/).includes(p.symbol==="RES"?p.value+"Ω":p.value)&&suitable(p,c));
    candidates.sort((a,b)=>Number(b.description.includes("厚膜"))-Number(a.description.includes("厚膜"))||a.code.localeCompare(b.code));
    if(known)candidates.unshift(known);
    const chosen=candidates[0];
    if(!chosen){missing.push(p.id);continue}
    suggestions.push({ref:p.id,mpn:chosen.name,code:chosen.code,packageName:chosen.packageName,
      description:chosen.description,alternatives:[...new Set(candidates.map(c=>c.code))].filter(code=>code!==chosen.code)});
  }
  return {suggestions,missing};
}

export async function passiveEstimate(design,lookup,request=fetch){
  const selection=await selectPassives(design,lookup);
  const {suggestions,missing}=selection;
  if(!suggestions.length)return selection;
  const rows=[[],...suggestions.map(s=>[s.ref,s.mpn,s.description,s.packageName,s.code,1,"未知"])];
  const {cost,pricedRows}=await quoteBom(rows,request);
  suggestions.forEach((s,i)=>{s.price=pricedRows[i+1][6]});
  return {suggestions,missing,cost,confirmed:false};
}


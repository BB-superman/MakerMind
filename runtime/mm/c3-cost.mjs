import {createHash} from "node:crypto";

export function readTier(html,sku,mpn,quantity){
  const products=Array.from(html.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/gs),m=>JSON.parse(m[1]));
  const product=products.find(x=>x["@type"]==="Product"&&x.sku===sku);
  if(!product||product.mpn?.trim().toUpperCase()!==mpn.trim().toUpperCase())throw Error("料号或型号不匹配");
  if(product.offers?.priceCurrency!=="USD")throw Error("币种未核实");
  const stream=Array.from(html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,".*?"\])\)<\/script>/gs),
    m=>JSON.parse(m[1])[1]).join("");
  const prices=new Map();
  for(const m of stream.matchAll(/\{[^{}]*"componentCode":"C\d+"[^{}]*"productPrice":[^{}]*\}/g)){
    const p=JSON.parse(m[0]);
    if(p.componentCode!==sku||p.deleted!==false||!Number.isInteger(p.startNumber)||p.startNumber<1||
      p.startNumber>quantity||!Number.isInteger(p.endNumber)||quantity>p.endNumber||
      !Number.isFinite(p.productPrice)||p.productPrice<=0)continue;
    prices.set(p.productPrice,{unit:p.productPrice,from:p.startNumber,to:p.endNumber});
  }
  if(prices.size!==1)throw Error("无唯一匹配的数量阶梯");
  return {...prices.values().next().value,availability:product.offers.availability??null};
}

// Reuse only successful, identical public quantity tiers during consecutive exports.
const recent=new Map();
export function stockStatus(availability){
  if(/^https?:\/\/schema\.org\/InStock$/.test(availability))return "页面显示有货";
  if(/^https?:\/\/schema\.org\/OutOfStock$/.test(availability))return "页面显示缺货";
  return "库存待核实";
}

export function stockSummary(quotes){
  const inStock=[],outOfStock=[],unknown=[];
  let micros=0;
  for(const q of quotes){
    const status=stockStatus(q.availability);
    if(status==="页面显示有货"&&Number.isFinite(q.subtotal)){
      inStock.push(...q.refs);
      micros+=Math.round(q.subtotal*1e6);
    }else if(status==="页面显示缺货")outOfStock.push(...q.refs);
    else unknown.push(...q.refs);
  }
  return {inStock,outOfStock,unknown,inStockSubtotal:inStock.length?micros/1e6:null};
}
let queue=Promise.resolve();
function publicPage(url,signal){
  const next=queue.then(async()=>{
    const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])});
    if(!res.ok)throw Error("HTTP "+res.status);
    return res.text();
  });
  queue=next.catch(()=>{}).then(()=>new Promise(resolve=>setTimeout(resolve,650)));
  return next;
}
export async function quoteBom(rows,request=fetch){
  const groups=new Map(),unpriced=[];
  for(const [ref,mpn,value,footprint,sku,qty] of rows.slice(1)){
    if(!/^C\d+$/.test(sku)){unpriced.push({ref,reason:"缺少商城料号"});continue}
    const group=groups.get(sku)??{sku,mpn,value,footprint,quantity:0,refs:[]};
    group.refs.push(ref);
    group.quantity+=qty;
    if(group.mpn!==mpn||group.value!==value||group.footprint!==footprint)group.conflict=true;
    groups.set(sku,group);
  }
  const signal=AbortSignal.timeout(30000);
  const quotes=await Promise.all([...groups.values()].map(async group=>{
    const {sku,mpn,quantity}=group;
    if(group.conflict)return {...group,reason:"同一料号的型号、参数或封装不一致"};
    if(!request)return {...group,reason:"未启用在线询价"};
    const url="https://jlcpcb.com/partdetail/"+sku;
    try{
      const key=JSON.stringify([sku,mpn,quantity]);
      const cached=request===fetch&&recent.get(key);
      if(cached&&Date.now()-Date.parse(cached.at)<300000)return {...group,...cached};
      let html;
      if(request===fetch){
        signal.throwIfAborted();
        html=await publicPage(url,signal);
      }else{
        const res=await request(url,{signal});
        if(!res.ok)throw Error("HTTP "+res.status);
        html=await res.text();
      }
      const tier=readTier(html,sku,mpn,quantity);
      const quote={url,...tier,at:new Date().toISOString(),
        sourceSha256:createHash("sha256").update(html).digest("hex")};
      if(request===fetch)recent.set(key,quote);
      return {...group,...quote};
    }catch(e){return {...group,url,reason:e.message}}
  }));
  const units=new Map();
  let micros=0;
  for(const q of quotes){
    if(q.reason){for(const ref of q.refs)unpriced.push({ref,reason:q.reason});continue}
    units.set(q.sku,q.unit);
    const amount=Math.round(q.unit*1e6)*q.quantity;
    q.subtotal=amount/1e6;
    micros+=amount;
  }
  const subtotal=units.size?micros/1e6:null;
  const cost={currency:"USD",basis:"单板用量，按商城料号合并，参考小计含缺货报价，不含运费、加工、结构和辅料",
    stock:stockSummary(quotes),
    subtotal,total:unpriced.length?null:subtotal,priced:rows.length-1-unpriced.length,unpriced,quotes};
  const pricedRows=rows.map((r,i)=>i&&units.has(r[4])?[...r.slice(0,-1),"USD "+units.get(r[4])]:r);
  return {cost,pricedRows};
}

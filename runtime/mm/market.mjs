import semver from "semver";
import {invoke} from "./eda.mjs";
import {setTimeout as delay} from "node:timers/promises";

function entry(item){
  if(/^[a-z0-9]{32}$/i.test(item.ext_uuid)&&/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(item.version)){
    const id=item.ext_uuid;
    return {id,release:item.current_ver_biz_key,version:item.version,name:item.display_name||item.name,
      publisher:item.publisher||item.nickname||"未知",license:item.license||"未标注",
      description:String(item.description||"").slice(0,500),installs:item.install_num};
  }
}

async function readCatalog(request){
  const signal=AbortSignal.timeout(15000);
  const items=new Map();
  let total;
  for(let page=1;;page++){
    const url="https://jlc-ext.com/api/v1/extensions/search?page="+page+"&pageSize=50";
    const res=await request(url,{signal});
    if(!res.ok)throw Error("广场返回 HTTP "+res.status);
    const {code,result}=await res.json();
    if(code!==0||result?.page!==page||!Array.isArray(result.lists)||!Number.isSafeInteger(result.total)||
       result.total<1)throw Error("扩展目录响应异常");
    total??=result.total;
    if(result.total!==total)throw Error("扩展目录已更新，请刷新");
    for(const item of result.lists){
      const ext=entry(item);
      if(ext)items.set(ext.id,ext);
    }
    if(page>=Math.ceil(total/50)){
      if(items.size!==total)throw Error("目录不完整，已识别 "+items.size+"/"+total);
      return [...items.values()];
    }
  }
}

export function parseMarket(html){
  // Read only the JSON payload shipped with the public catalogue. Never evaluate page scripts.
  const stream=Array.from(html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,".*?"\])\)<\/script>/gs),
    m=>JSON.parse(m[1])[1]).join("");
  const entries=new Map();
  for(const line of stream.split("\n")){
    if(!line.includes('"ext_uuid"'))continue;
    let tree;
    try{tree=JSON.parse(line.slice(line.indexOf(":")+1))}catch{continue}
    function visit(item){
      if(!item||typeof item!=="object")return;
      const ext=entry(item);
      if(ext){entries.set(ext.id,ext);return}
      Object.values(item).forEach(visit);
    }
    visit(tree);
  }
  if(!entries.size)throw Error("扩展广场暂时无法读取，仍可使用内置 Skill");
  return [...entries.values()];
}

function menus(config){
  const labels={pcb:"PCB",pcbView:"PCB",sch:"原理图",schView:"原理图",schematic:"原理图",panel:"面板"};
  const paths=[];
  function walk(items,path){
    if(!Array.isArray(items))return;
    for(const m of items){
      if(!m?.title)continue;
      const next=[...path,m.title];
      if(m.menuItems?.length)walk(m.menuItems,next);
      else paths.push(next.join(" · "));
    }
  }
  for(const [view,items] of Object.entries(config?.headerMenus??{}))walk(items,[labels[view]??view]);
  return paths;
}

export function marketService({eda,audit,request=fetch,run=invoke,wait=delay}){
  let catalog=[],notice="",pending;
  async function update(){
    try{
      catalog=await readCatalog(request);
      notice="";
    }catch(e){
      if(catalog.length){
        notice="更新失败，显示上次读取的扩展。"+e.message;
        return;
      }
      try{
        const res=await request("https://jlc-ext.com/",{signal:AbortSignal.timeout(15000)});
        if(!res.ok)throw Error("广场返回 HTTP "+res.status);
        catalog=parseMarket(await res.text());
        notice="仅显示广场首页，完整目录读取失败。"+e.message;
      }catch(err){notice=err.message}
    }
  }
  const inventory=async session=>{
    if(!session)return [];
    const rows=await run(eda.exe,["functions","--session",session]);
    return rows.filter(x=>x.config).map(({uuid,config:c})=>({id:uuid,name:c.displayName||c.name,version:c.version,
      menus:menus(c)}));
  };
  async function detail({id,version}){
    const ext=catalog.find(x=>x.id===id&&x.version===version);
    if(!ext)throw Error("扩展版本已变化，请刷新");
    if(!/^\d+$/.test(ext.release??""))return {state:"unknown",menus:[],readme:"广场未提供该版本的说明"};
    const res=await request("https://jlc-ext.com/api/v1/extensions/detail?bizKey="+ext.release,
      {signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Error("扩展详情返回 HTTP "+res.status);
    const {code,result:r}=await res.json();
    if(code!==0||r?.ext_uuid!==id||r.version!==version)throw Error("广场详情与所选版本不一致，请刷新");
    const range=String(r.engines?.eda??r.extension?.engines?.eda??"");
    let current=eda.version;
    if(!current&&eda.detect)try{current=await eda.detect()}catch{current=eda.version}
    const known=range.trim()&&semver.validRange(range)&&semver.valid(current);
    return {range,current,state:known?(semver.satisfies(current,range)?"matches":"mismatch"):"unknown",
      menus:menus(r.extension),readme:String(r.readme||"").slice(0,50000),category:String(r.categories||"")};
  }
  return {
    detail,
    async list(refresh=false){
      const session=eda.selected?String(eda.selected):"";
      if(!catalog.length||refresh||pending){
        pending??=update().finally(()=>{pending=undefined});
        await pending;
      }
      let message=notice;
      let installed=[];
      if(session){
        try{installed=await inventory(session)}catch(e){message+=" 无法读取当前会话扩展列表 "+e.message}
      }
      return {session,notice:message,items:catalog,installed};
    },
    async install({session,id,version}){
      const ext=catalog.find(x=>x.id===id&&x.version===version);
      if(!ext||!session||String(eda.selected)!==session)throw Error("扩展版本或 EDA 会话已变化，请刷新");
      const lookup=async()=>(await inventory(session)).find(x=>x.id===id);
      const existing=await lookup();
      if(existing){
        if(existing.version!==version)throw Error("已有其他版本，请在嘉立创扩展管理中决定是否升级");
        return {status:"当前会话已识别此版本",extension:existing};
      }
      if(String(eda.selected)!==session)throw Error("EDA 会话已切换，请刷新");
      const info=await detail({id,version});
      if(info.state==="mismatch")throw Error("当前 EDA "+info.current+" 不符合扩展声明 "+info.range);
      const log=state=>audit.append({type:"market.install",transactionId:id,state,message:ext.name+" "+version,details:{versionId:version}});
      await log("requested");
      try{
        if(String(eda.selected)!==session||!catalog.includes(ext))throw Error("会话或目录已变化，请刷新");
        const started=await run(eda.exe,["extension","install","--session",session,"--uuid",id,"--version",version],90000);
        if(started!==true)throw Error("官方客户端未启动安装");
        for(let i=0;i<3;i++){
          await wait(1500);
          const found=await lookup();
          if(found?.version===version){
            await log("registered");
            return {status:"当前会话已识别此版本，功能待实测",extension:found};
          }
        }
        await log("pending");
        return {status:"已发起安装，尚未在会话中识别，请稍后刷新"};
      }catch(e){await log("error");throw e}
    }
  };
}

import test from "node:test";
import assert from "node:assert/strict";
import {marketService,parseMarket} from "./market.mjs";
const id="k"+"a".repeat(31),version="1.2.3";
const payload="a:"+JSON.stringify([{data:[{ext_uuid:id,version,name:"Test",license:"MIT"}]}])+"\n";
const html="<script>self.__next_f.push("+JSON.stringify([1,payload])+")</script>";
const request=async()=>({ok:true,text:async()=>html});
const session="test-session";
function fixture(register){
  const events=[],calls=[],eda={selected:session,exe:"cli"};
  let started=false;
  const market=marketService({eda,request,audit:{append:e=>events.push(e.state)},wait:async()=>{},
    run:async(exe,args)=>{
      calls.push(args);
      if(args[0]==="extension"){started=true;return true}
      return started&&register?[{uuid:id,config:{version,name:"Test",headerMenus:{pcbView:[{title:"menu"}]}}}]:[];
    }});
  return {events,calls,eda,market};
}
test("public catalogue retains nonhex IDs and rejects unrelated pages",()=>{
  assert.equal(parseMarket(html)[0].id,id);
  assert.throws(()=>parseMarket("<html></html>"));
});
test("official install uses displayed version and rereads the original session",async()=>{
  const f=fixture(true);
  await f.market.list();
  const result=await f.market.install({session,id,version});
  assert.deepEqual(f.calls.find(a=>a[0]==="extension"),["extension","install","--session",session,"--uuid",id,"--version",version]);
  assert.deepEqual(result.extension.menus,["PCB · menu"]);
  assert.deepEqual(f.events,["requested","registered"]);
  await f.market.install({session,id,version});
  assert.equal(f.calls.filter(a=>a[0]==="extension").length,1);
});
test("install started alone remains pending and stale selections are rejected",async()=>{
  const f=fixture(false);
  await f.market.list();
  await f.market.install({session,id,version});
  assert.deepEqual(f.events,["requested","pending"]);
  await assert.rejects(f.market.install({session,id,version:"9.9.9"}));
  f.eda.selected="other";
  await assert.rejects(f.market.install({session,id,version}));
  assert.equal(f.calls.filter(a=>a[0]==="extension").length,1);
});
test("catalogue loads all pages once and keeps the complete cache on a partial refresh",async()=>{
  const pages=[];
  let broken=false;
  const market=marketService({eda:{},request:async url=>{
    const page=Number(new URL(url).searchParams.get("page"));
    pages.push(page);
    const lists=Array.from({length:page===1?50:1},(_,i)=>({
      ext_uuid:String((page-1)*50+i).padStart(32,"0"),version,name:"item-"+page+"-"+i
    }));
    if(broken&&page===2)lists[0].ext_uuid="0".repeat(32);
    return {ok:true,json:async()=>({code:0,result:{page,total:51,lists}})};
  }});
  const [a,b]=await Promise.all([market.list(),market.list()]);
  assert.deepEqual(pages,[1,2]);
  assert.equal(a.items.length,51);
  assert.equal(b.items[50].name,"item-2-0");
  broken=true;
  const stale=await market.list(true);
  assert.match(stale.notice,/上次读取/);
  assert.deepEqual(stale.items,a.items);
  assert.equal((await market.list()).notice,stale.notice);
});
test("homepage fallback discloses partial coverage",async()=>{
  const {market}=fixture(false);
  assert.match((await market.list()).notice,/仅显示广场首页/);
});

test("published requirements and nested commands are read before installation",async()=>{
  const eda={selected:session,version:"4.1.140"};
  const calls=[];
  let range="^4.1.0",release=version;
  const market=marketService({eda,run:async (_,args)=>{calls.push(args[0]);return []},
    request:async url=>({ok:true,json:async()=>({code:0,result:url.includes("/search?")?
      {page:1,total:1,lists:[{ext_uuid:id,version,current_ver_biz_key:"123"}]}:
      {ext_uuid:id,version:release,engines:{eda:range},readme:"指南",
        extension:{headerMenus:{pcb:[{title:"检查",menuItems:[{title:"布线"}]}]}}}})})});
  await market.list();
  const guide=await market.detail({id,version});
  assert.equal(guide.state,"matches");
  assert.deepEqual(guide.menus,["PCB · 检查 · 布线"]);
  range="^5.0.0";
  await assert.rejects(market.install({session,id,version}),/不符合/);
  assert.ok(!calls.includes("extension"));
  range="not declared";
  assert.equal((await market.detail({id,version})).state,"unknown");
  release="2.0.0";
  await assert.rejects(market.detail({id,version}),/不一致/);
});


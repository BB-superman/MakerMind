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
  assert.deepEqual(result.extension.menus,["pcbView · menu"]);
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

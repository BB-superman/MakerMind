import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {readFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../",import.meta.url));
const desktop=join(root,"desktop"),require=createRequire(join(desktop,"package.json"));
const {build}=require("esbuild"),{chromium}=require("playwright");
const read=name=>JSON.parse(readFileSync(join(root,"docs/reports",name+".json")));
const audit=read("68-c3-audit"),revisions=read("67-c3-revisions").report;
const versions=revisions.map((r,i)=>({...r,audit:audit[i],version:i+1,id:audit[i].versionId,status:i?"candidate":"accepted"}));
const dir=join(root,"local-data","workspace-check");
mkdirSync(dir,{recursive:true});
await build({stdin:{resolveDir:desktop,loader:"tsx",contents:`
import {createRoot} from 'react-dom/client';
import {BoardWorkspace} from './src/renderer/src/components/app-rail/BoardWorkspace';
const root=createRoot(document.querySelector('#root'));
window.actions=[];
window.render=(versions,editable)=>root.render(<BoardWorkspace boards={{current:versions[0].id,versions}}
  editable={editable} reviews={{}} tracking={false} result="" change={async(...args)=>window.actions.push(args)}/>);
`},bundle:true,jsx:"automatic",outfile:join(dir,"test.js"),define:{"process.env.NODE_ENV":'"production"'}});
const browser=await chromium.launch({channel:"msedge",headless:true});
try{
  for(const width of [360,1000]){
    const page=await browser.newPage({viewport:{width,height:width===360?640:800}});
    page.setDefaultTimeout(3000);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.setContent('<style>body{background:#eceff2}</style><main id="root"></main>');
    await page.addStyleTag({path:join(dir,"test.css")});
    await page.addScriptTag({path:join(dir,"test.js")});
    const render=(v,edit=true)=>page.evaluate(([v,edit])=>window.render(v,edit),[v,edit]);
    await render(versions);
    const button=name=>page.getByRole("button",{name,exact:true});
    await page.locator(".mm-board-entry").click();
    await button("接受为开发版本").waitFor();
    const check=async name=>{
      assert.ok(await page.locator(".mm-board-panel").evaluate(el=>el.scrollWidth<=el.clientWidth&&
        [...el.querySelectorAll(".mm-board-body,footer,nav")].every(x=>x.scrollWidth<=x.clientWidth)));
      await page.screenshot({path:join(dir,width+"-"+name+".png")});
    };
    await check("changes");
    await button("有检查未通过，查看原因").click();
    await page.getByText(/异网走线间距 3 项/).waitFor();
    assert.equal(await page.locator(".mm-check strong").first().innerText(),"失败");
    await check("audit");
    await button("显示全部检查").click();
    assert.equal(await page.locator(".mm-check").count(),15);
    await button("成果交付").click();
    await button("检查装配 STEP").click();
    assert.deepEqual(await page.evaluate(()=>window.actions),[[versions[1].id,"inspect-step"]]);
    await check("delivery");
    await render([versions[0],{...versions[1],conflicts:["J2 位置冲突"]}]);
    await page.getByRole("alert").waitFor();
    assert.ok(await button("接受为开发版本").isDisabled());
    await render(versions,false);
    await button("接受为开发版本").waitFor({state:"detached"});
    assert.equal(await button("拓竹本地切片 · 不打印").count(),0);
    await page.getByRole("combobox").selectOption(versions[0].id);
    await button("改版差异").click();
    await page.getByText(versions[0].summary).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({state:"hidden"});
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width,"OK");
  }
}finally{await browser.close()}

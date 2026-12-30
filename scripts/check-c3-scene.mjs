import {createRequire} from "node:module";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const {chromium}=createRequire(new URL("../desktop/package.json",import.meta.url))("playwright");
const browser=await chromium.launch({channel:"msedge",headless:true});
try{
  for(const arg of process.argv.slice(2)){
    const dir=resolve(arg,"MakerMind-C3");
    const read=file=>JSON.parse(readFileSync(join(dir,file+".json")));
    const {counts}=read("route-review");
    const page=await browser.newPage({viewport:{width:1050,height:900}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(join(dir,"index.html")).href);
    assert.deepEqual(errors,[]);
    const text=await page.locator("body").innerText();
    assert.ok(text.includes(counts.tracks+" 段走线")&&text.includes(counts.vias+" 个过孔环"));
    const match=text.match(/深色为 (\d+) .*浅色菱形为 (\d+)/);
    assert.equal(+match[1]+ +match[2],read("native-placement").placement.length);
    const views=new Set();
    for(const mode of ["top","bottom","assembly"]){
      await page.selectOption("#mode",mode);
      assert.equal(await page.isDisabled("#spread"),mode!=="assembly");
      const image=await page.locator("canvas").screenshot({timeout:5000});
      if(mode!=="assembly"){
        const pixels=await page.evaluate(async base64=>{
          const img=new Image();
          img.src="data:image/png;base64,"+base64;
          await img.decode();
          const c=document.createElement("canvas");
          c.width=img.width;c.height=img.height;
          const ctx=c.getContext("2d");
          ctx.drawImage(img,0,0);
          const data=ctx.getImageData(0,0,c.width,c.height).data;
          let green=0,orange=0,blue=0;
          for(let i=0;i<data.length;i+=4){
            const r=data[i],g=data[i+1],b=data[i+2];
            if(g>r+40&&g>b)green++;
            if(r>g+35&&g>b+25)orange++;
            if(b>g+20&&g>r+30)blue++;
          }
          return {green,orange,blue};
        },image.toString("base64"));
        console.log(mode,pixels);
        assert.ok(pixels.green>30000);
        assert.ok((mode==="top"?pixels.orange:pixels.blue)>100);
      }
      views.add(createHash("sha256").update(image).digest("hex"));
    }
    assert.equal(views.size,3);
    assert.deepEqual(errors,[]);
    console.log(arg,counts,match[1],match[2],views.size);
    await page.close();
  }
}finally{await browser.close()}



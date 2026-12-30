import {createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {join,dirname,relative,resolve} from "node:path";
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,readdirSync,mkdtempSync,existsSync} from "node:fs";
import {auditBoard} from "./c3-audit.mjs";
import {passiveEstimate} from "./c3-passives.mjs";
import {quoteBom,stockStatus} from "./c3-cost.mjs";
import {productPage} from "./c3-page.mjs";

const hash=f=>createHash("sha256").update(readFileSync(f)).digest("hex");
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const csv=v=>'"'+String(v).replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"';
export function bomRows(design,native){
  const parts=Object.fromEntries(Object.values(native.pcb.components).map(c=>[c.props.Designator,c.props]));
  const rows=design.parts.map(p=>[p.id,p.ic||p.symbol?.name||(typeof p.symbol==="string"?p.symbol:null)||parts[p.id]?.Name||"未知",p.value||"—",
    parts[p.id]?.FootprintName||p.footprint?.name||(typeof p.footprint==="string"?p.footprint:null)||parts[p.id]?.["Supplier Footprint"]||"未知",p.lcsc||"未知",1,"未知"]);
  return [["位号","器件","参数","封装","商城料号","数量","单价"],...rows,["外接","OLED 128×64","I²C","待选型","未知",1,"未知"]];
}
export function deliveryRows(pricedRows,cost){
  const statuses=new Map(cost.quotes.map(q=>[q.sku,stockStatus(q.availability)]));
  return pricedRows.map((row,i)=>[...row,i?statuses.get(row[4])??"待选型":"报价时库存"]);
}
export function verifyBundle(dir){
  const manifest=read(join(dir,"manifest.json"));
  return manifest.files.filter(f=>!existsSync(join(dir,f.path))||hash(join(dir,f.path))!==f.sha256).map(f=>f.path);
}
export async function exportClimate(v,result,outputRoot,online=false,lookup){
  const src=dirname(v.candidatePath);
  const report=auditBoard(v,result);
  const base=resolve(outputRoot??join(src,"deliveries"));
  mkdirSync(base,{recursive:true});
  const root=mkdtempSync(join(base,"V"+v.version+"-"));
  const dir=join(root,"MakerMind-C3"),files=[];
  const add=(name,source=join(src,name))=>{
    const dest=join(dir,name);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(source,dest);
    files.push(name);
  };
  const save=(name,data)=>{
    writeFileSync(join(dir,name),typeof data==="string"?data:JSON.stringify(data,null,2));
    files.push(name);
  };
  for(const file of readdirSync(v.candidatePath,{recursive:true,withFileTypes:true})){
    if(!file.isFile())continue;
    const name=relative(src,join(file.parentPath,file.name)).replaceAll("\\","/");
    if(!name.includes("/.tmp/")&&/\.(eprj3|epcb2|esch2|ecfg|evar)$/i.test(name))add(name);
  }
  if(![".eprj3",".esch2",".epcb2"].every(ext=>files.some(f=>f.endsWith(ext))))throw Error("EDA 工程不完整");
  for(const name of ["design.json","native-placement.json","route-input.json","route-review.json","shell-status.json",
    "enclosure/lid.step","enclosure/lower-shell.step","enclosure/enclosure.step","enclosure/lid.stl","enclosure/lower-shell.stl",
    "firmware/platformio.ini","firmware/src/main.cpp","firmware/include/climate_mapping.h","firmware/include/unit_switch.h","firmware/status.json"])add(name);
  if(existsSync(join(src,"interface-spice.json")))add("interface-spice.json");
  if(result.schematic&&existsSync(join(result.schematic,"verification.json")))add("verification.json",join(result.schematic,"verification.json"));
  const licenses=join(src,"firmware/.pio/libdeps/thermometer");
  const missing=[];
  for(const lib of ["Adafruit BusIO","Adafruit GFX Library","Adafruit SHT31 Library","Adafruit SSD1306"]){
    const license=["LICENSE","license.txt"].map(f=>join(licenses,lib,f)).find(existsSync);
    if(license)add("licenses/"+lib+".txt",license);
    else missing.push(lib);
  }
  const image=!missing.length&&["mapping","firmware"].every(id=>report.checks.find(c=>c.id===id)?.state==="passed");
  if(image)add("firmware/firmware.bin");
  const job=read(join(src,"cad-job.json"));
  if(job.parameters.keycaps?.length){
    add("enclosure/keycaps.step");
    add("enclosure/keycaps.stl");
  }
  save("cad-job.json",{...job,outDir:"enclosure"});
  save("version-audit.json",report);
  const design=read(join(dir,"design.json"));
  const rawRows=bomRows(design,read(join(dir,"native-placement.json")));
  const {cost,pricedRows}=await quoteBom(rawRows,online?fetch:null);
  const rows=deliveryRows(pricedRows,cost);
  if(online&&lookup&&design.parts.some(p=>!p.lcsc&&["RES","CAP"].includes(p.symbol)))
    cost.passives=await passiveEstimate(design,lookup);
  save("cost.json",cost);
  save("BOM.csv","\uFEFF"+rows.map(r=>r.map(csv).join(",")).join("\r\n"));
  save("revision.json",{version:v.version,id:v.id,base:v.base,options:v.option,changes:v.diff,conflicts:v.conflicts,locks:v.locks});
  save("README.txt",["MakerMind 桌面温湿度计 V"+v.version+" · 内部开发副本，禁止生产发布",
    "解压后打开 index.html，拖动三维模型，使用滑块分解。可切换顶层和底层查看走线。器件显示为尺寸包络或中心标记，仅作定位参考。",
    "嘉立创 EDA V4 打开 C3Climate.eprj3 目录中的同名工程。先查看 version-audit.json 中的未通过项。",
    "J1 外接屏引脚顺序为 3V3、SDA、SCL、GND，核对模块实际排针与地址后再连接。",
    "在 firmware 目录用 PlatformIO 执行 pio run -e thermometer。编译所需依赖由 PlatformIO 管理。",
    image?"附带应用镜像，未烧录、未实测，不含引导程序和分区表。":"仅含固件源码，镜像校验或依赖许可不完整。",
    ...missing.map(x=>"缺少许可文件 "+x),"报价来源、数量区间和缺失项见 cost.json。未报价物料、安装辅料及结构成本不能按零计算。",
    ...(cost.stock.outOfStock.length?["报价时页面显示缺货的位号 "+cost.stock.outOfStock.join("、")+"。参考小计含这些报价，未自动换料。"]:[]),
    ...job.assumptions,
    "未提供制造文件。外部分发前还需复核所有依赖及器件库许可。"].join("\r\n"));
  save("index.html",productPage(dir,v,report,rows,cost));
  const manifest={versionId:v.id,version:v.version,productionEligible:false,firmwareImage:image,missingLicenses:missing,
    files:files.sort().map(path=>({path,sha256:hash(join(dir,path))}))};
  save("manifest.json",manifest);
  const archive=join(root,"MakerMind-C3-V"+v.version+".zip");
  await promisify(execFile)(process.platform==="win32"?"tar.exe":"bsdtar",["-a","-cf",archive,"MakerMind-C3"],{cwd:root,windowsHide:true});
  return {cost:{subtotal:cost.subtotal,priced:cost.priced,unknown:cost.unpriced.length,total:cost.total},archive,dir,page:join(dir,"index.html"),sha256:hash(archive),files:files.length,firmwareImage:image,productionEligible:false};
}

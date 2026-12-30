import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {join,basename,isAbsolute} from "node:path";
import {existsSync,readFileSync,mkdtempSync,writeFileSync,statSync} from "node:fs";
import {createHash} from "node:crypto";

const exec=promisify(execFile);
const hash=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
export function sliceArgs(root,config,dest){
  const {machine,processProfile,filament}=config;
  for(const file of [machine,processProfile,filament]){
    if(!file||!isAbsolute(file)||file.includes(";")||!file.toLowerCase().endsWith(".json"))throw Error("请配置机型、工艺与耗材 JSON");
  }
  return ["--orient","--arrange","1","--load-settings",machine+";"+processProfile,
    "--load-filaments",filament,"--slice","0","--export-3mf",dest,
    join(root,"enclosure","lower-shell.stl"),join(root,"enclosure","lid.stl")];
}

export async function localSlice(root,config){
  if(!config.exe||!/^bambu-studio(?:-console)?\.exe$/i.test(basename(config.exe))||!existsSync(config.exe))
    throw Error("未配置拓竹 Studio 程序");
  const dir=mkdtempSync(join(root,"slice-"));
  const output=join(dir,"enclosure.3mf");
  const args=sliceArgs(root,config,output);
  const {stdout,stderr}=await exec(config.exe,args,{cwd:dir,windowsHide:true,timeout:300000,maxBuffer:16*1024*1024});
  writeFileSync(join(dir,"slice.log"),stdout+"\n"+stderr);
  const {stdout:list}=await exec("tar.exe",["-tf",output],{windowsHide:true});
  const plates=list.split(/\r?\n/).filter(f=>/^Metadata\/plate_\d+\.gcode$/i.test(f));
  if(!plates.length)throw Error("输出中没有实际切片路径文件");
  for(const plate of plates){
    const {stdout:code}=await exec("tar.exe",["-xOf",output,plate],{windowsHide:true,maxBuffer:64*1024*1024});
    if(!/^G1\s+.*\bE\d/m.test(code))throw Error("切片未检测到挤出路径");
  }
  return {output,sha256:hash(output),bytes:statSync(output).size,plates:plates.length,printed:false};
}

export async function inspectStep(root){
  const [{default:init},{setOC,importSTEP,measureVolume}]=await Promise.all([import("replicad-opencascadejs"),import("replicad")]);
  setOC(await init());
  const file=join(root,"enclosure","enclosure.step");
  const shape=await importSTEP(new Blob([readFileSync(file)],{type:"model/step"}));
  const bounds=shape.boundingBox;
  const size=[bounds.width,bounds.height,bounds.depth];
  const job=JSON.parse(readFileSync(join(root,"cad-job.json"),"utf8")).parameters;
  const expected=[job.outerWidthMm,job.outerDepthMm,job.innerHeightMm+job.baseThicknessMm+job.lidThicknessMm];
  const volume=measureVolume(shape);
  return {sha256:hash(file),sizeMm:size.map(x=>Number(x.toFixed(3))),expectedMm:expected,
    volumeMm3:Number(volume.toFixed(3)),faces:shape.faces.length,
    passed:volume>0&&size.every((x,i)=>Math.abs(x-expected[i])<=0.05)};
}

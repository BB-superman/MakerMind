import {createHash} from "node:crypto";
import {mkdirSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";

const hash=text=>createHash("sha256").update(text).digest("hex");
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname} from "node:path";

export async function fetchSkill(source){
  const match=/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(tree|blob)\/([\w.-]+)(?:\/(.*?))?)?\/?$/i.exec(source.trim());
  if(!match)throw Error("请输入公开 GitHub 仓库、目录或 SKILL.md 链接");
  const [,owner,repo,kind,ref="HEAD",sub=""]=match;
  const project=owner+"/"+repo.replace(/\.git$/,"");
  const path=decodeURIComponent(sub).replace(/(^|\/)SKILL\.md$/,"").replace(/\/$/,"");
  if(ref.startsWith("-")||[owner,repo,ref,...path.split("/")].some(s=>s===".."||s==="."||s.includes("\\")))throw Error("无效来源");
  if(kind==="blob"&&!sub.endsWith("SKILL.md"))throw Error("请选择 SKILL.md");
  const root=mkdtempSync(join(tmpdir(),"mm-skill-"));
  const git=async (...args)=>(await promisify(execFile)("git",args,{
    cwd:root,windowsHide:true,timeout:60000,maxBuffer:8000000,
    env:{...process.env,GIT_TERMINAL_PROMPT:"0",GIT_ALLOW_PROTOCOL:"https"}
  })).stdout;
  try{
    await git("init","--bare","--quiet");
    await git("fetch","--quiet","--no-tags","--depth=1","https://github.com/"+project+".git",ref);
    const sha=(await git("rev-parse","FETCH_HEAD")).trim();
    const tree=(await git("ls-tree","-r","-l","-z",sha)).split("\0")
      .map(line=>/^100[0-7]+ blob ([a-f0-9]+) +([0-9]+)\t(.+)$/s.exec(line))
      .filter(Boolean).map(m=>({oid:m[1],size:Number(m[2]),path:m[3]}));
    const dirs=tree.filter(x=>/(^|\/)SKILL\.md$/.test(x.path)).map(x=>x.path.slice(0,-8).replace(/\/$/,""));
    const choices=dirs.filter(d=>!path||d===path||d.startsWith(path+"/"));
    if(!choices.length)throw Error("该目录没有 SKILL.md");
    const dir=choices.includes(path)?path:choices.length===1?choices[0]:null;
    if(dir===null)throw Error("请粘贴具体 Skill 目录链接，可选 "+choices.slice(0,8).join("、"));
    const prefix=dir?dir+"/":"";
    const files={};
    let missing=0,total=0;
    const entries=tree.filter(x=>x.path.startsWith(prefix)&&/\.(md|txt|json|ya?ml)$/i.test(x.path))
      .sort((a,b)=>Number(b.path===prefix+"SKILL.md")-Number(a.path===prefix+"SKILL.md"));
    for(const x of entries){
      if(x.size>512000||total+x.size>4000000||Object.keys(files).length>=200){missing++;continue}
      files[x.path.slice(prefix.length)]=await git("cat-file","blob",x.oid);
      total+=x.size;
    }
    if(!files["SKILL.md"]?.trim())throw Error("SKILL.md 为空或超过 512 KB");
    const id="gh-"+hash(project+"/"+dir).slice(0,20);
    return {id,name:project+(dir?"/"+dir:""),sha,files,missing,enabled:false};
  }finally{
    if(dirname(root)===tmpdir())rmSync(root,{recursive:true,force:true});
  }
}

export function extensionSkills(root,builtin){
  mkdirSync(root,{recursive:true});
  const file=id=>{if(!/^gh-[a-f0-9]{20}$/.test(id))throw Error("无效扩展");return join(root,id+".json")};
  const read=id=>JSON.parse(readFileSync(file(id),"utf8"));
  const save=s=>writeFileSync(file(s.id),JSON.stringify(s));
  const info=s=>({kind:"external",id:s.id,name:s.name,version:s.sha.slice(0,10),instructionSha256:hash(s.files["SKILL.md"]),
    instructionPath:"https://github.com/"+s.name.split("/").slice(0,2).join("/")+"/tree/"+s.sha+"/"+s.name.split("/").slice(2).join("/"),
    status:"unverified",enabled:s.enabled,description:s.files["SKILL.md"].match(/^description:\s*(.+)$/m)?.[1]?.slice(0,220)||"GitHub Skill",
    evidence:(s.enabled?"已启用":"未启用")+" · 仅供聊天读取，未执行脚本 · "+Object.keys(s.files).length+" 份文档，未下载 "+s.missing+" 份"});
  return {
    async install(url){const s=await fetchSkill(url);save(s);return {status:"已导入，请查看说明后启用"}},
    toggle(id){const s=read(id);s.enabled=!s.enabled;save(s);return {status:s.enabled?"已启用":"已停用"}},
    list(options,all=false){
      const skills=builtin.list(options);
      const extra=[];
      for(const f of readdirSync(root))if(/^gh-[a-f0-9]{20}\.json$/.test(f)){
        try{const s=read(f.slice(0,-5));if(all||s.enabled)extra.push(info(s))}catch{continue}
      }
      return [...skills,...extra];
    },
    inspect(id,path="SKILL.md",preview=false){
      if(!/^gh-[a-f0-9]{20}$/.test(id))return builtin.inspect(id,path);
      const s=read(id);
      if(!preview&&!s.enabled)throw Error("该 Skill 尚未启用");
      if(!Object.hasOwn(s.files,path))throw Error("未导入该文件");
      return {skill:info(s),file:path,text:s.files[path],sha256:hash(s.files[path]),references:Object.keys(s.files)};
    }
  };
}


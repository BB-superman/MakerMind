import {join,basename} from "node:path";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
const labels={exe:"拓竹 Studio 程序",machine:"机型配置",processProfile:"工艺配置",filament:"耗材配置"};
export function sliceSettings(directory,dialog){
  const path=join(directory,"bambu-local.json");
  const config=existsSync(path)?JSON.parse(readFileSync(path,"utf8")):{};
  const defaults=["C:/Program Files/Bambu Studio/bambu-studio.exe","C:/Program Files/Bambu Studio/bambu-studio-console.exe"];
  config.exe??=defaults.find(existsSync);
  function get(){
    for(const [id,title] of Object.entries(labels)){
      if(!config[id]||!existsSync(config[id]))throw Error("请先在扩展中心选择"+title);
    }
    return {...config};
  }
  async function settings(id){
    if(id){
      if(!Object.hasOwn(labels,id))throw Error("未知配置");
      const picked=await dialog.showOpenDialog({title:"选择"+labels[id],properties:["openFile"],
        filters:[{name:labels[id],extensions:[id==="exe"?"exe":"json"]}]});
      if(!picked.canceled){
        const file=picked.filePaths[0];
        if(id==="exe"){
          if(!/^bambu-studio(?:-console)?\.exe$/i.test(basename(file)))throw Error("请选择拓竹 Studio 可执行程序");
        }else JSON.parse(readFileSync(file,"utf8").replace(/^\uFEFF/,""));
        config[id]=file;
        writeFileSync(path,JSON.stringify(config,null,2));
      }
    }
    return Object.entries(labels).map(([key,title])=>({key,title,file:config[key]&&existsSync(config[key])?basename(config[key]):""}));
  }
  return {get,settings};
}

const fs=require('fs'),path=require('path')
const root='dist/MakerMind-0.2',res=root+'/resources',app=fs.mkdtempSync('upstream/stage-')
const original=path.join(process.env.LOCALAPPDATA,'Programs/orca/resources')
const copy=(a,b)=>fs.cpSync(a,b,{recursive:true})
fs.mkdirSync(app,{recursive:true})
for(const name of fs.readdirSync('upstream/electron'))if(name!=='electron.exe'&&name!=='resources')copy('upstream/electron/'+name,root+'/'+name)
for(const name of ['node_modules','ripgrep','native-chat-visuals','onboarding','plugins','skills','skill-data'])if(!fs.existsSync(res+"/"+name)&&fs.existsSync(original+'/'+name))copy(original+'/'+name,res+'/'+name)
for(const name of ['resources','out'])copy('desktop/'+name,app+'/'+name)
const pkg=require('./desktop/package.json')
fs.writeFileSync(app+'/package.json',JSON.stringify({name:'makermind',productName:'MakerMind',version:'0.2.0',main:pkg.main,type:pkg.type}))
copy('desktop/LICENSE',res+'/ORCA-LICENSE.txt')
copy('runtime/node_modules',res+'/mm-runtime/node_modules')
copy(process.execPath,res+'/mm-runtime/node_modules/.bin/node.exe')

const {createPackageWithOptions}=require('./packaging/node_modules/@electron/asar/lib/asar.js')
createPackageWithOptions(app,res+'/app.asar',{unpackDir:'out/main'}).catch(e=>{console.error(e);process.exitCode=1})



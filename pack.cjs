const fs=require('fs'),path=require('path')
const root='dist/MakerMind-0.2',res=root+'/resources',app=fs.mkdtempSync('upstream/stage-')
// Rebuild into a clean generated directory. Node's Windows cpSync can fail with
// ERROR_SUCCESS when it overwrites existing Electron files from an earlier package.
fs.rmSync(root,{recursive:true,force:true})
fs.mkdirSync(root,{recursive:true})
const original=path.resolve(process.env.MAKERMIND_RUNTIME_RESOURCES||'local-data/Install/MakerMind-0.2/resources')
if(!fs.existsSync(path.join(original,'node_modules','@orca','windows-security'))){throw new Error(`MakerMind runtime resources not found at ${original}`)}
const copy=(a,b)=>fs.cpSync(a,b,{recursive:true})
fs.mkdirSync(app,{recursive:true})
for(const name of fs.readdirSync('upstream/electron'))if(name!=='electron.exe'&&name!=='resources')copy('upstream/electron/'+name,root+'/'+name)
for(const name of ['node_modules','ripgrep','native-chat-visuals','onboarding','plugins','skills','skill-data'])if(!fs.existsSync(res+"/"+name)&&fs.existsSync(original+'/'+name))copy(original+'/'+name,res+'/'+name)
copy('desktop/resources',app+'/resources')
for(const name of ['main','preload','renderer','cli','shared','relay','package.json']){
 const source=path.join('desktop/out',name)
 if(fs.existsSync(source))copy(source,path.join(app,'out',name))
}
const pkg=require('./desktop/package.json')
fs.writeFileSync(app+'/package.json',JSON.stringify({name:'makermind',productName:'MakerMind',version:'0.2.0',main:pkg.main,type:pkg.type}))
copy('desktop/LICENSE',res+'/THIRD-PARTY-LICENSES.txt')
copy('runtime/node_modules',res+'/mm-runtime/node_modules')
fs.cpSync('runtime/mm',res+'/mm-runtime/mm',{
 recursive:true,filter:file=>!/[.](test|tmp)[.]mjs$/.test(file)
})
copy('runtime/mm/cad-worker.mjs',res+'/mm-runtime/cad-worker.mjs')
copy(process.execPath,res+'/mm-runtime/node_modules/.bin/node.exe')
copy('resources/easyeda/skills',res+'/easyeda-skills')
copy('resources/product-cases',res+'/product-cases')
const ngspiceSource=path.resolve('local-data/Tools/ngspice-47/Spice64')
if(fs.existsSync(path.join(ngspiceSource,'bin','ngspice_con.exe'))){
 copy(path.join(ngspiceSource,'bin'),res+'/ngspice/bin')
 copy(path.join(ngspiceSource,'docs','COPYING'),res+'/ngspice/COPYING')
}

const {createPackageWithOptions}=require('./packaging/node_modules/@electron/asar/lib/asar.js')
createPackageWithOptions(app,res+'/app.asar',{unpackDir:'out/main'}).catch(e=>{console.error(e);process.exitCode=1})



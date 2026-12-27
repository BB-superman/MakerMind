import fs from 'node:fs'
import * as R from 'resedit'
const exe=R.NtExecutable.from(fs.readFileSync('upstream/electron/electron.exe'),{ignoreCert:true})
const res=R.NtExecutableResource.from(exe)
const icons=R.Data.IconFile.from(fs.readFileSync('desktop/resources/build/icon.ico')).icons.map(i=>i.data)
for(const g of R.Resource.IconGroupEntry.fromEntries(res.entries))R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,g.id,g.lang,icons)
for(const v of R.Resource.VersionInfo.fromEntries(res.entries)){
 for(const lang of v.getAllLanguagesForStringValues())v.setStringValues(lang,{ProductName:'MakerMind',FileDescription:'MakerMind',OriginalFilename:'MakerMind.exe',InternalName:'MakerMind',ProductVersion:'0.2.0'})
 v.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync('dist/MakerMind-0.2/MakerMind.exe',Buffer.from(exe.generate()))

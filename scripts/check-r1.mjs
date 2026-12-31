import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
const script=readFileSync('docs/reports/120-index.html','utf8').split('<script>')[1].split('</script>')[0]
let length=0,download
const node=()=>({value:'',style:{},append(){},click(){},add(){},replaceChildren(){length=0},insertRow(){length++;return {insertCell:node}}})
const elements={}
const document={createElement:node,getElementById:id=>elements[id]??=node()}
runInNewContext(script,{document,Option:class{},Blob,URL:{createObjectURL(blob){download=blob}},setTimeout(){}})
assert(length>426)
for(const [key,n] of Object.entries({all:426,coded:114,generate:75,repair:239,native:426})){
 elements.gap.value=key
 elements.gap.oninput()
 assert.equal(length,n,key)
}
elements.q.value='MM-K-b1d271be6337'
elements.q.oninput()
assert.equal(length,1)
elements.save.onclick()
const [{audit}]=JSON.parse(await download.text())
assert.equal(Object.keys(audit.states).length,11)
assert(audit.origins.every(o=>o.url.includes(o.commit)))
assert.equal(audit.beforeAfter,null)
console.log('R1 组合筛选、导出及来源追溯通过')


import {readFileSync, statSync} from 'node:fs'
import {resolve, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const docs = ['README.md','README.en.md','ACCEPTANCE.md','CONTRIBUTING.md','docs/README.md',
  'docs/INSTALL.md','docs/GALLERY.md','docs/QUICKSTART.md','docs/case-studies/dew.md',
  ...['architecture','integrations','development','validation','workflows'].map(d => 'docs/'+d+'/README.md')]
const targets = []
for (const file of docs) {
  const full = resolve(root,file)
  const md = readFileSync(full,'utf8')
  const home = file.startsWith('README')
  const images = new Set()
  const urls = new Set()
  for (const m of md.matchAll(/(!?)\[[^\]]*\]\(([^)]+)\)|(?:src|href)="([^"]+)"/g)) {
    const url = m[2] || m[3]
    urls.add(url)
    if (/^(https?:|#)/.test(url)) continue
    const path = resolve(dirname(full),decodeURIComponent(url.split('#')[0]))
    assert(statSync(path),file+' '+url)
    if (m[1] || m[0].startsWith('src=')) images.add(path)
  }
  if (home) {
    assert(md.includes('#嘉立创EDA AI生态热身赛'))
    assert(!/\borca\b/i.test(md))
    const bytes = [...images].reduce((sum,path) => sum+statSync(path).size,0)
    assert(bytes < 2*1024*1024 && images.size >= 4)
    console.log(file,bytes,'image bytes')
    targets.push([...urls].filter(u => !/^README/.test(u)).sort())
  }
}
assert.deepEqual(...targets)
console.log(docs.length,'documents checked')

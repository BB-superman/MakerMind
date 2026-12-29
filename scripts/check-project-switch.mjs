import { cp, mkdtemp } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { EasyEdaCliAdapter } from '../runtime/mm/eda.mjs'
import { manifestDirectory } from '../runtime/mm/mutation.mjs'

const [exe, ...inputs] = process.argv.slice(2)
assert(exe && inputs.length === 2, 'node scripts/check-project-switch.mjs <EDA.exe> <A.eprj3> <B.eprj3>')
const root = await mkdtemp(resolve('local-data/switch-'))
const copies = []
const before = []
const editor = new EasyEdaCliAdapter(exe)
const sessions = new Set()
try {
  for (const [index, source] of inputs.entries()) {
    before.push((await manifestDirectory(source)).fingerprint)
    const copy = join(root, index + '.eprj3')
    await cp(source, copy, {recursive:true})
    copies.push(copy)
  }
  const graphs = []
  for (const index of [0,1,0]) {
    await editor.openProjectPath(copies[index])
    assert.equal(resolve(editor.status().path), copies[index])
    sessions.add(editor.selected)
    const graph = await editor.projectGraph()
    const summary = JSON.stringify(graph.boards.map(({pcb}) => [pcb.components.length, pcb.nets.length]))
    assert.ok(graph.boards[0].pcb.components.length > 0); console.log(index, summary)
    graphs.push(summary)
  }
  assert.ok(graphs[0] && graphs[1])
  assert.notEqual(graphs[0], graphs[1])
  assert.equal(graphs[0],graphs[2])
} finally {
  for (const id of sessions) await editor.closeOwnedSession(id).catch(()=>{})
  editor.close()
  for (const [index, fingerprint] of before.entries()) {
    assert.equal((await manifestDirectory(inputs[index])).fingerprint, fingerprint)
    console.log('原件未变', index, fingerprint)
  }
}


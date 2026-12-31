import { statSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { discoverNgspice } from './simulation.mjs'

const downloads = new Map([
  ['eda', 'https://lceda.cn/page/download'],
  ['git', 'https://git-scm.com/downloads/win'],
  ['spice', 'https://ngspice.sourceforge.io/download.html']
])

export function dependencyUrl(id) {
  if (!downloads.has(id)) throw Error('未知依赖')
  return downloads.get(id)
}

function installed(path) {
  try {
    const info = statSync(path)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

export function localDependencies(eda, env = process.env) {
  const paths = (env.PATH || '').split(delimiter).filter(Boolean)
  for (const root of [env.ProgramFiles, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')]) {
    if (root) paths.push(join(root, 'Git', 'cmd'))
  }
  const git = paths.map(dir => join(dir.replace(/^"|"$/g, ''), 'git.exe')).find(installed)
  const spice = discoverNgspice().path
  return {
    eda: installed(eda) ? eda : '',
    git: git || '',
    spice: installed(spice) ? spice : ''
  }
}

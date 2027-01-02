import { discoverPlatformio } from './cross-domain.mjs'
import { statSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { discoverNgspice } from './simulation.mjs'

const downloads = new Map([
  ['pio', 'https://docs.platformio.org/en/latest/core/installation/index.html'],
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
  const root = join(import.meta.dirname, '../../engineering-tools')
  const group = (...files) => files.every(file => installed(join(root, file))) ? join(root, files[0]) : ''
  const pio = discoverPlatformio({env})
  const packages = 'Lib/site-packages'
  const bundledPio = group('pio/python3/python.exe', 'pio/python3/Lib/site-packages/platformio/__main__.py',
    'pio/platforms/espressif32/platform.json', 'pio/packages/tool-scons/scons.py')
  return {
    eda: installed(eda) ? eda : '',
    git: git || '',
    pio: pio.source === 'bundled' ? bundledPio : (installed(pio.path) ? pio.path : ''),
    circuit: group('python/python.exe','P7libs/python/lcapy/__init__.py','P7libs/python/spicelib/__init__.py','P7libs/python/sympy/__init__.py'),
    board: group('P9/em37/openEMS/openEMS.exe','P9/lib/gerbonara/__init__.py',
      'P9/eext-paden-integration-HEAD/paden-service/problem.py','P9/eext-paden-integration-HEAD/paden-service/solver.py',
      'P9/eext-paden-integration-HEAD/paden-service/mesh_pure.py','P9/pcb-thermal-lab-HEAD/pcbthermal/fvm.py',
      'P9/pcb-thermal-lab-HEAD/pcbthermal/model.py','P9/KiPIDA-HEAD/solver.py',
      'freerouting-265d36/freerouting-cli.exe'),
    parts: group('V04/tools/elec/python.exe', 'V04/tools/elec/'+packages+'/easyeda2kicad/__main__.py',
      'V04/tools/ato/python.exe','V04/tools/ato/'+packages+'/atopile/parse.py'),
    assembly: group('V04/tools/cad/python.exe','V04/tools/cad/'+packages+'/build123d/__init__.py',
      'V04/tools/cad/'+packages+'/imageio_ffmpeg/__init__.py',
      'P9/cad/cadquery/__init__.py','V04/tools/openscad-2021.01/openscad.com'),
    print: group('V04/tools/PrusaSlicer-2.9.8/prusa-slicer-console.exe'),
    emulator: group('P9/fw/unicorn/__init__.py','P9/fw/elftools/__init__.py'),
    spice: installed(spice) ? spice : ''
  }
}

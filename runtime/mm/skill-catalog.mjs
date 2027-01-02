// Private resource packages are not independently callable skills.
export const packages = {
  project: 'easyeda-eprj3-skill',
  geometry: 'makermind-pcb',
  rules: 'easyeda-agent',
  api: 'easyeda-api-skill',
  format: 'easyeda-format-skill',
  extension: 'extension-dev-skill',
  fanout: 'easyeda-enhanced-schematic-skill'
}

const migrated = new Map([
  [packages.rules,'schematic'], [packages.fanout,'schematic'],
  [packages.project,'engine'], [packages.api,'engine'], [packages.format,'engine'],
  [packages.extension,'engine'], ['makermind-hardware','pcb'],
  ['product-requirements','requirements'], ['schematic-refinement','schematic'],
  ['schematic-simulation','simulation']
])

export function canonicalId(id) {
  return migrated.has(id) ? 'makermind-'+migrated.get(id) : id
}

export function canonicalBlock(id) {
  const value = String(id || '')
  const prefix = packages.project+'.'
  return value.startsWith(prefix) ? 'makermind-engine.'+value.slice(prefix.length) : value
}

// Runtime results are stored separately from capability definitions.
export const catalog = {
  engine: {
    title:'工程引擎', dependencies:['嘉立创后台接口','工程读写工具'],
    files:[packages.project+'/scripts/lib/pcb-model.js',packages.api+'/SKILL.md',packages.format+'/skill_zh-cn/validate-source.js',packages.extension+'/SKILL.md'],
  },
  requirements: {
    title:'需求分析', dependencies:['需求流程','器件与成本'],
    files:['makermind-schematic/references/design-flow.md','makermind-components/scripts/quote.mjs'],
  },
  components: {
    title:'器件与成本', dependencies:['立创商城核价脚本'],
    files:['makermind-components/scripts/quote.mjs'],
  },
  schematic: {
    title:'原理图设计', dependencies:['工程引擎','设计规则','精修与连接检查'],
    files:['makermind-engine/SKILL.md','makermind-schematic/references/design-flow.md',
      'makermind-schematic/scripts/sections.mjs','makermind-schematic/scripts/batch.mjs',
      'makermind-schematic/scripts/design.mjs','makermind-schematic/scripts/capture.mjs',
      'makermind-schematic/scripts/layout-check.mjs','makermind-schematic/scripts/connectivity-diff.mjs','makermind-schematic/scripts/geometry-check.mjs'],
  },
  simulation: {
    title:'原理图仿真', dependencies:['工程引擎','ngspice','扩展分析按需加载'],
    files:['makermind-engine/SKILL.md','makermind-simulation/scripts/benches.mjs',
      'makermind-simulation/scripts/planner.mjs','makermind-simulation/scripts/corners.py',
      'makermind-simulation/scripts/extended.mjs','makermind-simulation/scripts/copilot/search.mjs'],
  },
  pcb: {
    title:'PCB 设计', dependencies:['工程引擎','布局与布线测量工具'],
    files:[packages.geometry+'/scripts/measure-placement.mjs',packages.geometry+'/scripts/measure-routing.mjs',
      packages.rules+'/references/pcb-routing.md'],
  },
  'pcb-simulation': {
    title:'PCB 仿真', dependencies:['双层板快照与制造文件','本机 P9 数值环境','ngspice'],
    files:['board.py','analysis.py','run.py','em.py','impedance.cjs'].map(file=>'makermind-pcb-simulation/scripts/'+file),
  },
  render: {
    title:'产品渲染',dependencies:['Atlas Render','CadQuery'],
    files:['makermind-render/scripts/render.mjs','makermind-render/scripts/assembly.py','makermind-render/scripts/publication.py'],
  },
  firmware: {
    title:'固件开发', dependencies:['PlatformIO','目标板工具链','按架构选用模拟器'],
    files:['makermind-firmware/SKILL.md'],
  },
  mechanical: {
    title:'结构设计', dependencies:['CadQuery','trimesh'],
    files:['makermind-mechanical/SKILL.md'],
  },
  review: {
    title:'工程审查', dependencies:['连接检查','仿真复算'],
    files:['makermind-review/scripts/review.mjs','makermind-schematic/scripts/connectivity-diff.mjs','makermind-simulation/scripts/benches.mjs'],
  }
}

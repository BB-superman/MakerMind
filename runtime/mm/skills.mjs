import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync, renameSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import { packages, catalog, canonicalId } from './skill-catalog.mjs'
import { discoverNgspice } from './simulation.mjs'

export { packages, canonicalId }

function skillRoots() {
  return [
    process.env.MAKERMIND_SKILLS_DIR,
    process.resourcesPath && join(process.resourcesPath, 'easyeda-skills'),
    join(process.cwd(), 'resources', 'easyeda', 'skills'),
    join(process.cwd(), '..', 'resources', 'easyeda', 'skills'),
    join(process.cwd(), 'MakerMind', 'resources', 'easyeda', 'skills')
  ].filter(Boolean)
}

function findSkillsDir() {
  for (const root of skillRoots()) {
    if (existsSync(join(root, 'makermind-engine'))) return resolve(root)
  }
  throw Error('未找到嘉立创 Skill 资料目录')
}

export function skillsDirectory() {
  return findSkillsDir()
}

function frontmatter(text) {
  text = String(text || '').replace(/^\uFEFF/, '')
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!match) return {}
  const result = {}
  let section = ''
  let folded = ''
  for (const line of match[1].split(/\r?\n/)) {
    const indented = /^\s+(.+)$/.exec(line)
    if (indented) {
      if (folded && result[folded] !== undefined) {
        result[folded] = `${result[folded]} ${indented[1].trim()}`.trim()
      } else if (section === 'metadata') {
        const nested = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(indented[1])
        if (nested) result[`metadata.${nested[1]}`] = nested[2].trim().replace(/^['"]|['"]$/g, '')
      }
      continue
    }
    folded = ''
    section = ''
    const item = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(line)
    if (!item) continue
    const key = item[1]
    const raw = item[2].trim()
    if (!raw) {
      section = key
      continue
    }
    if (raw === '>-' || raw === '|') {
      result[key] = ''
      folded = key
      continue
    }
    result[key] = raw.replace(/^['"]|['"]$/g, '')
  }
  return result
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

let historyPath
let history={}

export function loadSkillHistory(folder) {
  historyPath=join(folder,'builtin-skill-runs.json')
  try {
    history=existsSync(historyPath) ? JSON.parse(readFileSync(historyPath,'utf8')) : {}
  } catch(error) {
    console.warn('内置技能运行记录读取失败',error.message)
    history={}
  }
}

function saveRun(id, run) {
  const next={...history,[id]:run}
  try {
    writeFileSync(historyPath+'.tmp',JSON.stringify(next))
    renameSync(historyPath+'.tmp',historyPath)
    history=next
  } catch(error) {
    console.warn('内置技能运行记录写入失败',error.message)
  }
}

export function startSkill(key, call) {
  if(!historyPath || !Object.hasOwn(catalog,key)) return ()=>{}
  const id='makermind-'+key
  let hash
  try {
    hash=sha256File(join(findSkillsDir(),id,'SKILL.md'))
  } catch(error) {
    console.warn('技能入口读取失败',error.message)
    return ()=>{}
  }
  const run={hash,runId:randomUUID(),call,updatedAt:Date.now()}
  saveRun(id,run)
  return (execution,validation,status='pending')=>{
    if(history[id]?.runId!==run.runId) return
    saveRun(id,{...run,execution,validation,status,updatedAt:Date.now()})
  }
}

export function listSkills() {
  const root = findSkillsDir()
  return Object.entries(catalog).map(([key, def]) => {
    const id='makermind-'+key
    const instructionPath=id+'/SKILL.md'
    const entry=join(root,instructionPath)
    const text=existsSync(entry) && statSync(entry).isFile() ? readFileSync(entry,'utf8') : ''
    const meta=frontmatter(text)
    const version=meta['metadata.version']
    const loaded=meta.name===id && Boolean(version && meta.description)
    const missing=[...def.files,id+'/scripts/batch.mjs'].filter(file=>!statSync(join(root,file),{throwIfNoEntry:false})?.isFile())
    if(key==='simulation' && !discoverNgspice().available) missing.push('ngspice')
    const instructionSha256=text ? sha256File(entry) : ''
    const recent=history[id]?.hash===instructionSha256 ? history[id] : {}
    const ready=loaded && !missing.length
    const legacy=recent.updatedAt && !recent.runId
    const confirmed=recent.runId && recent.execution && recent.validation
    const status=!ready ? 'blocked' : confirmed && ['verified','partial'].includes(recent.status)
      ? recent.status : 'pending'
    const evidence=recent.updatedAt
      ? (legacy?'旧版记录，待重新核对':'最近调用')+' · '+new Date(recent.updatedAt).toLocaleString('zh-CN')
      : '当前版本暂无调用记录'
    return {
      id, kind:'builtin', name:'MakerMind '+def.title, version, instructionPath,
      description:meta.description, instructionSha256,
      license:'见第三方声明 THIRD_PARTY.md', dependencies:def.dependencies, missing, status,
      checks:{加载:loaded?'成功':'入口异常',依赖:missing.length?'缺少 '+missing.join('、'):'基础文件齐全',
        历史调用:recent.call || '暂无记录',历史执行:recent.execution || '暂无记录',
        成果验证:legacy ? '待重新核对' : recent.validation || '待验证'},
      evidence
    }
  })
}

export function builtinEntry(key) {
  const id='makermind-'+key
  const skill=listSkills().find(item=>item.id===id)
  if(!skill || skill.status==='blocked') throw Error('技能不可用 '+id+' '+(skill?.missing.join('、') || '请检查入口'))
  return join(findSkillsDir(),id)
}

export function inspectSkill(id, file = 'SKILL.md') {
  if (!/^[a-z0-9-]+$/i.test(String(id || ''))) throw Error('Skill 标识无效')
  const root = findSkillsDir()
  const original=id
  id=canonicalId(id)
  const skill = listSkills().find((item) => item.id === id)
  if (!skill) throw Error('未找到 Skill')
  const pcbFile=id==='makermind-pcb' && /^(profiles|provenance|scripts)\//.test(file)
  const legacyFile=original!==id && file!=='SKILL.md' && Object.values(packages).includes(original)
  const engineResource=id==='makermind-engine' && /^(api|format|extension)\//.test(file)
    ? packages[file.split('/')[0]] : null
  if(engineResource) file=file.slice(file.indexOf('/')+1)
  const projectFile=file!=='scripts/batch.mjs' && id==='makermind-engine' && /^(docs|test|scripts|recipe|templates)\//.test(file)
  const skillDir = resolve(root, engineResource || (legacyFile ? original : projectFile ? packages.project : pcbFile ? packages.geometry : id))
  let target = !engineResource && file === 'SKILL.md' ? resolve(root, skill.instructionPath) : resolve(skillDir, String(file || ''))
  const rel = relative(skillDir, target)
  if (!rel || isAbsolute(rel) || rel.startsWith('..') || rel.includes(`..${sep}`) || resolve(target) !== target) {
    throw Error('Skill 文件路径无效')
  }
  const allowed = ['.md', '.json', '.txt', '.js', '.mjs', '.cjs', '.yaml', '.yml']
  if (!allowed.includes(extname(target).toLowerCase())) throw Error('该 Skill 文件类型不允许读取')
  if (!existsSync(target) || !statSync(target).isFile()) throw Error('Skill 文件不存在')
  const stat = statSync(target)
  if (stat.size > 160000) throw Error('Skill 文件过大，请按需读取更具体的参考页')
  return {
    skill,
    file: relative(skillDir, target).replaceAll(sep, '/'),
    sha256: sha256File(target),
    text: readFileSync(target, 'utf8')
  }
}

export function skillPromptSummary() {
  return listSkills().map((skill) => `${skill.id}@${skill.version}: ${skill.status}`).join('; ')
}

// Read only reviewed design rules. Host commands and permissions belong to MakerMind.
export function agentGuidance(phases, { explicitTracks = false } = {}) {
  try {
    if (!existsSync(join(findSkillsDir(), packages.rules, 'SKILL.md'))) return ''
    return reviewedGuidance(phases, explicitTracks)
  } catch {
    // Missing or incompatible guidance is reported by the caller.
    return ''
  }
}

function reviewedGuidance(phases, explicitTracks) {
  const text = readFileSync(join(findSkillsDir(),packages.rules,'SKILL.md'),'utf8')
  const lines = text.split(/\r?\n/).map(line => line.trim())
  function rule(prefix) {
    const line = lines.find(item => item.startsWith(prefix))
    if (!line) throw Error('MakerMind 规则缺失 ' + prefix)
    return line.replace(/^(?:- |\d+\. )/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  }
  const guidance = ['MakerMind · 设计指导，仅使用当前宿主提供的工具和输出格式。']
  if (phases.includes('wish')) guidance.push('[wish] ' + rule('1. 明确供电') + ' 首页只讨论，需求卡确认后生成。')
  if (phases.includes('sch')) guidance.push('[sch] ' + rule('- 保留全部物理脚') + '逐项核对外围直连、位号和可见文字。' +
    '普通信号只用网络标签，禁用网络连接符。相邻同地脚共线，每个连通组一个地符号，不叠加 GND 标签。按文字包络避让、短标签成列，逐脚对账。')
  if (phases.includes('part')) guidance.push('[part] ' + rule('- 库中的相近型号'))
  if (phases.includes('H4')) guidance.push('[H4] 分布局、铺铜前后及重开验收。原生 DRC 与独立检查分别报告。' + rule('- DRC、连接检查') + rule('离线通过'))
  if (phases.includes('H5')) guidance.push('[H5] ' + rule('- PCB 按真实机械') +
    '保持机械锁定。自由板先模块后板框，主芯片及去耦、电源、其余组依次试摆。去耦贴近服务脚优先于对齐，核对电源回路。' + rule('完成前按'))
  if (phases.includes('escape')) {
    const reference = inspectSkill('makermind-schematic', 'references/pcb-routing.md').text
    const checks = reference.match(/对每个有网络的贴片焊盘报告[\s\S]*?联合预留。/)
    if (!checks) throw Error('缺少逐脚可布性规则')
    guidance.push('[escape] ' + checks[0].replace(/\r?\n/g, '') + ' 缺少几何或检查结果时标待验证。')
  }
  if (phases.includes('silk')) {
    const finish = rule('| 丝印与收尾 |').split('|')[3].trim()
    guidance.push('[silk] 布线 DRC 收敛后核对' + finish.replace('（`pcb silk-plan`）', ''))
  }
  if (phases.includes('H6')) {
    // Keep only the compatible pre-routing steps. Do not import the upstream
    // early pour when its wording changes.
    const order = '先识别差分对和预留密脚出口，再布电源干线'
    const ground = explicitTracks ? '仅无平面且要求全网显式铜线的配方最后连接返回网，不可套到温湿度计。' :
      '地铜最后铺。此前仅延后指定平面地网缺铜和断连检查，不忽略短路和间距。双层低速板按实际禁铜区双面铺铜，重建并核对铜岛、地孔和入口至全部地脚。'
    guidance.push('[H6] ' + order + '，电源沿主干分支，不穿芯片下方。先差分再普通信号。' + ground +
      '禁用官方自动布线。先保连通与无违规，再优化线长与过孔。横竖主干、短 45° 过渡。清线保护分支、锁定和差分。仅同阶段可移动阻挡网可拆。' + rule('- 布线是增量的').replace(/；$/, '。'))
  }
  if (phases.includes('H7')) guidance.push('[H7] 只讨论模式禁止写入。获准后仅在候选副本创建检查点，保留锁定和回退证据。' + rule('回读身份') + rule('7. 稳定检查点'))
  return guidance.join('\n')
}

export function hardwareSkillPrompt(text,{wish=false}={}) {
  const query=String(text??'')
  if (!query.trim() || /^(?:什么是|解释一下|介绍一下|what is )/i.test(query.trim()) ||
      /(?:是什么|什么意思)[？?。\s]*$/.test(query)) return ''
  const phases=[]
  const creation=wish || /(?:做|设计|创建|生成|开发|制作|搭建|想要|立项|新建).*(?:板|电路|仪|计|传感|硬件|控制器|滤波器|分压|驱动|显示|模块|产品|装置|灯|PCB)|(?:画板|做板|许愿|硬件立项)/i.test(query)
  if (creation) phases.push('wish')
  const pcb=/PCB|电路板|画板|做板|板框|板子/i.test(query)
  if (pcb || /DRC|ERC|网络检查|板级检查|净距|线距|电气检查|电源回路|阻抗|差分|断网|飞线/i.test(query)) phases.push('H4')
  if (creation || pcb || /布局|摆件|摆放|去耦|封装|焊盘|天线|热隔离|移动器件|锁定器件/.test(query)) phases.push('H5')
  if (pcb || /布线|走线|过孔|覆铜|铺铜|地铜|清线|差分|回流|斜线|飞线/.test(query)) phases.push('H6')
  const extra = []
  if (creation || /原理图|网标|网[络格]标签|接地符号|地符号|引脚连接|schematic/i.test(query)) extra.push('sch')
  if (creation || /选型|选料|替代料|器件库|封装/.test(query)) extra.push('part')
  if (/出线|逃线|逃逸|可布性|焊盘出口|布不通|fanout/i.test(query)) extra.push('escape')
  if (/丝印|silkscreen/i.test(query)) extra.push('silk')
  if (!phases.length && !extra.length && !/工程改版|工程回退|回读工程|候选版本|改版电路|重布/.test(query)) return ''
  return agentGuidance([...phases,...extra,'H7']) || 'MakerMind 规则未加载，暂停设计并检查安装。'
}

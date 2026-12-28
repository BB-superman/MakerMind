import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, delimiter, extname, join, relative, resolve, sep } from 'node:path'

const DEFAULT_EVIDENCE = {}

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
    if (existsSync(join(root, 'easyeda-eprj3-skill'))) return resolve(root)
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

function readEvidence(root) {
  const path = join(root, 'evaluation.json')
  try {
    return { ...DEFAULT_EVIDENCE, ...JSON.parse(readFileSync(path, 'utf8')) }
  } catch {
    return DEFAULT_EVIDENCE
  }
}

function findInstruction(root, id) {
  const direct = join(root, id, 'SKILL.md')
  if (existsSync(direct)) return direct
  const nested = join(root, id, 'skill_zh-cn', 'SKILL.md')
  return existsSync(nested) ? nested : ''
}

let cachedRoot = ''
let cachedAt = 0
let cachedSkills = []

export function listSkills({ refresh = false } = {}) {
  const root = findSkillsDir()
  if (!refresh && cachedRoot === root && cachedSkills.length > 0 && Date.now() - cachedAt < 30000) {
    return cachedSkills
  }
  const evidence = readEvidence(root)
  const skills = []
  for (const name of readdirSync(root)) {
    const dir = join(root, name)
    let stat
    try { stat = statSync(dir) } catch { continue }
    if (!stat.isDirectory()) continue
    const instruction = findInstruction(root, name)
    if (!instruction) continue
    const text = readFileSync(instruction, 'utf8')
    const meta = frontmatter(text)
    const pkgPath = join(root, name, 'package.json')
    let pkg = {}
    try { pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) } catch {}
    const record = evidence[name] || {}
    skills.push({
      id: name,
      name: meta.name || pkg.name || name,
      version: meta.version || pkg.version || meta['metadata.version'] || '',
      license: meta.license || pkg.license || (/Apache-2\.0/.test(text.slice(0, 2000)) ? 'Apache-2.0' : ''),
      description: meta.description || pkg.description || '',
      instructionPath: relative(root, instruction).replaceAll(sep, '/'),
      instructionSha256: sha256File(instruction),
      packageScripts: Object.keys(pkg.scripts || {}),
      status: record.status || 'unverified',
      role: record.role || 'unknown',
      evidence: record.evidence || '尚未完成本地实测',
      verifiedVersions: record.verifiedVersions || []
    })
  }
  cachedRoot = root
  cachedAt = Date.now()
  cachedSkills = skills
  return skills
}

export function inspectSkill(id, file = 'SKILL.md') {
  if (!/^[a-z0-9-]+$/i.test(String(id || ''))) throw Error('Skill 标识无效')
  const root = findSkillsDir()
  const skill = listSkills().find((item) => item.id === id)
  if (!skill) throw Error('未找到 Skill')
  const skillDir = resolve(root, id)
  let target = file === 'SKILL.md' ? resolve(root, skill.instructionPath) : resolve(skillDir, String(file || ''))
  const rel = relative(skillDir, target)
  if (!rel || rel.startsWith('..') || rel.includes(`..${sep}`) || resolve(target) !== target) {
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

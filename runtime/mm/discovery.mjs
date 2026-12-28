import { execFile } from 'node:child_process'
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const runFile = promisify(execFile)

// These are product signatures, not installation locations. Every actual path is
// discovered from the machine at runtime and can also be overridden by the user.
const EDA_EXECUTABLE_NAMES = ['lceda-pro.exe', 'easyeda-pro.exe']
const EDA_PRODUCT_PATTERN = /嘉立创\s*EDA.*专业版|LCEDA[\s_-]*Pro|EasyEDA[\s_-]*Pro/i
const CC_SWITCH_EXECUTABLE_NAMES = ['cc-switch.exe', 'ccswitch.exe']
const CC_SWITCH_PRODUCT_PATTERN = /CC[\s_-]*Switch/i
const CC_SWITCH_DATABASE_NAMES = ['cc-switch.db']
const SKIPPED_DIRECTORIES = new Set(
  [
    '$Recycle.Bin',
    'System Volume Information',
    'Windows',
    'WinSxS',
    'Recovery',
    'PerfLogs',
    'MSOCache',
    'node_modules',
    '.git',
    '.hg',
    '.svn',
    'Temp',
    'tmp',
    'Cache',
    'Caches',
    'Code Cache',
    'GPUCache',
    'Microsoft',
    'Packages',
    'pip-cache',
    'pip',
    'npm-cache',
    'pnpm-store',
    'NuGet',
    'D3DSCache',
    'CrashDumps',
  ].map((name) => name.toLowerCase()),
)

function asArray(value) {
  if (Array.isArray(value)) return value
  return value == null ? [] : [value]
}

function samePath(left, right) {
  return process.platform === 'win32'
    ? resolve(left).toLowerCase() === resolve(right).toLowerCase()
    : resolve(left) === resolve(right)
}

function addUniqueCandidate(list, value, source) {
  if (typeof value !== 'string') return
  const candidate = value.trim().replace(/^"(.*)"$/, '$1').replace(/,\s*\d+$/, '')
  if (!candidate) return
  const existing = list.find((item) => samePath(item.path, candidate))
  if (existing) {
    if (!existing.sources.includes(source)) existing.sources.push(source)
    return
  }
  list.push({ path: resolve(candidate), sources: [source] })
}

function pathCandidatesFromCommand(value) {
  if (typeof value !== 'string') return []
  const quoted = value.match(/"([^"]+\.exe)"/i)?.[1]
  if (quoted) return [quoted]
  const bare = value.match(/(?:^|\s)([A-Za-z]:[\\/][^"<>|]+?\.exe)(?=\s|$)/i)?.[1]
  return bare ? [bare] : []
}

function listExecutableNames(directory, names, depth = 1, seen = new Set()) {
  if (!directory || depth < 0) return []
  let key
  try {
    key = resolve(directory).toLowerCase()
  } catch {
    return []
  }
  if (seen.has(key)) return []
  seen.add(key)
  const wanted = new Set(names.map((name) => name.toLowerCase()))
  const results = []
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    return []
  }
  for (const entry of entries) {
    const full = join(directory, entry.name)
    if (entry.isFile() && wanted.has(entry.name.toLowerCase())) results.push(full)
  }
  if (depth === 0) return results
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())) continue
    results.push(...listExecutableNames(join(directory, entry.name), names, depth - 1, seen))
  }
  return results
}

/**
 * Bounded breadth-first search by exact filename. It intentionally never
 * assumes a particular drive letter or vendor installation directory.
 */
export function scanRootsForFiles(
  roots,
  fileNames,
  {
    maxDepth = 4,
    timeLimitMs = 3000,
    maxDirectories = 20000,
    readDirectory = readdirSync,
    exists = existsSync,
  } = {},
) {
  const wanted = new Set(fileNames.map((name) => name.toLowerCase()))
  const started = Date.now()
  const queue = []
  const seen = new Set()
  const found = []
  for (const root of asArray(roots)) {
    if (!root) continue
    const absolute = resolve(root)
    const normalized = absolute.toLowerCase()
    if (seen.has(normalized) || !exists(absolute)) continue
    seen.add(normalized)
    queue.push({ directory: absolute, depth: 0 })
  }
  let visited = 0
  while (queue.length && visited < maxDirectories && Date.now() - started < timeLimitMs) {
    const { directory, depth } = queue.shift()
    visited++
    let entries
    try {
      entries = readDirectory(directory, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(directory, entry.name)
      if (entry.isFile() && wanted.has(entry.name.toLowerCase())) found.push(full)
      if (depth >= maxDepth || !entry.isDirectory()) continue
      if (SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())) continue
      const normalized = full.toLowerCase()
      if (seen.has(normalized)) continue
      seen.add(normalized)
      queue.push({ directory: full, depth: depth + 1 })
    }
  }
  return found
}

async function scanWindowsHost() {
  if (process.platform !== 'win32') return { apps: [], drives: [], processes: [] }
  const script = `
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
$keys = @(
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$apps = @()
foreach ($key in $keys) {
  $apps += Get-ItemProperty -Path $key -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName } |
    Select-Object DisplayName, InstallLocation, DisplayIcon, UninstallString
}
$drives = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty DeviceID)
$processes = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match '(?i)lceda|easyeda|cc-switch|ccswitch' } |
  Select-Object Name, ExecutablePath)
@{ apps = $apps; drives = $drives; processes = $processes } | ConvertTo-Json -Depth 4 -Compress
`
  try {
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    const { stdout } = await runFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 12000, maxBuffer: 2 * 1024 * 1024 },
    )
    const parsed = JSON.parse(stdout.trim() || '{}')
    return {
      apps: asArray(parsed.apps),
      drives: asArray(parsed.drives).filter((drive) => typeof drive === 'string' && /^[A-Za-z]:$/.test(drive)),
      processes: asArray(parsed.processes),
    }
  } catch {
    return { apps: [], drives: [], processes: [] }
  }
}

function commonScanRoots(host, env) {
  const roots = []
  const addRoot = (root) => {
    if (typeof root === 'string' && root.trim() && existsSync(root)) roots.push(resolve(root))
  }
  addRoot(env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Programs') : '')
  addRoot(env.ProgramFiles)
  addRoot(env.ProgramW6432)
  addRoot(env['ProgramFiles(x86)'])
  addRoot(env.ProgramData)
  for (const drive of host.drives || []) addRoot(drive + '\\')
  return roots
}

function catalogCandidates(host, names, productPattern, env) {
  const result = []
  for (const app of host.apps || []) {
    if (!productPattern.test(String(app.DisplayName || app.displayName || ''))) continue
    const positions = [app.InstallLocation, app.installLocation]
    for (const command of [app.DisplayIcon, app.displayIcon, app.UninstallString, app.uninstallString]) {
      for (const item of pathCandidatesFromCommand(command)) positions.push(dirname(item))
    }
    for (const position of positions) {
      if (typeof position !== 'string' || !position.trim()) continue
      const directory = resolve(position.replace(/^"(.*)"$/, '$1'))
      for (const executable of listExecutableNames(directory, names, 2)) {
        addUniqueCandidate(result, executable, 'registry')
      }
    }
  }
  for (const process of host.processes || []) {
    const name = String(process.Name || process.name || '')
    const executable = process.ExecutablePath || process.executablePath
    if (names.some((item) => item.toLowerCase() === name.toLowerCase()) && executable) {
      addUniqueCandidate(result, executable, 'process')
    }
  }
  const pathValue = env.PATH || env.Path || env.path || ''
  for (const directory of pathValue.split(';').map((item) => item.trim().replace(/^"(.*)"$/, '$1'))) {
    if (!directory) continue
    for (const name of names) {
      const executable = join(directory, name)
      if (existsSync(executable)) addUniqueCandidate(result, executable, 'path')
    }
  }
  return result
}

export async function discoverEasyEda({
  env = process.env,
  home = homedir(),
  persisted = '',
  host,
  shouldScanDisk = true,
} = {}) {
  const machine = host || (await scanWindowsHost())
  const candidates = []
  for (const key of ['MAKERMIND_EDA_EXE']) {
    const explicit = env[key]
    if (explicit && existsSync(explicit)) addUniqueCandidate(candidates, explicit, 'environment')
  }
  if (persisted && existsSync(persisted)) addUniqueCandidate(candidates, persisted, 'remembered')
  for (const item of catalogCandidates(machine, EDA_EXECUTABLE_NAMES, EDA_PRODUCT_PATTERN, env)) {
    addUniqueCandidate(candidates, item.path, item.sources[0])
  }
  const registryDirectories = []
  for (const app of machine.apps || []) {
    if (EDA_PRODUCT_PATTERN.test(String(app.DisplayName || app.displayName || '')) && app.InstallLocation) {
      registryDirectories.push(app.InstallLocation)
    }
  }
  if (shouldScanDisk && candidates.length === 0) {
    const scanned = scanRootsForFiles(
      [...registryDirectories, ...commonScanRoots(machine, env), home],
      EDA_EXECUTABLE_NAMES,
      { maxDepth: 3, timeLimitMs: 3200, maxDirectories: 24000 },
    )
    for (const executable of scanned) addUniqueCandidate(candidates, executable, 'disk-scan')
  }
  for (const candidate of candidates) {
    const executableName = basename(candidate.path).toLowerCase()
    let score = 0
    if (candidate.sources.includes('environment')) score += 120
    if (candidate.sources.includes('remembered')) score += 110
    if (candidate.sources.includes('registry')) score += 90
    if (candidate.sources.includes('process')) score += 80
    if (candidate.sources.includes('path')) score += 60
    if (candidate.sources.includes('disk-scan')) score += 20
    if (executableName === 'lceda-pro.exe') score += 15
    candidate.score = score
  }
  candidates.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
  return {
    executable: candidates[0]?.path || '',
    candidates,
    sources: [...new Set(candidates.flatMap((candidate) => candidate.sources))],
  }
}

function ccDatabaseScore(path, { env, home, persisted }) {
  const lower = path.toLowerCase().replace(/\\/g, '/')
  let score = 0
  if (persisted && samePath(path, persisted)) score += 150
  if (env.MAKERMIND_CCSWITCH_DB && samePath(path, env.MAKERMIND_CCSWITCH_DB)) score += 150
  if (basename(path).toLowerCase() === 'cc-switch.db') score += 40
  if (/(^|\/)(\.cc-switch|cc-switch|ccswitch)(\/|$)/i.test(lower)) score += 90
  if (home && lower.startsWith(resolve(home).toLowerCase().replace(/\\/g, '/') + '/')) score += 35
  if (/(^|\/)(backups?|archive|logs?|old)(\/|$)/i.test(lower)) score -= 100
  try {
    const info = statSync(path)
    if (info.isFile() && info.size > 0) score += 15
    score += Math.min(10, info.mtimeMs / 1e15)
  } catch {
    return -Infinity
  }
  try {
    const descriptor = openSync(path, 'r')
    const bytes = Buffer.alloc(16)
    try {
      readSync(descriptor, bytes, 0, 16, 0)
    } finally {
      closeSync(descriptor)
    }
    const header = bytes.toString('utf8')
    if (header === 'SQLite format 3\u0000') score += 50
    else score -= 80
  } catch {
    score -= 40
  }
  return score
}

export async function discoverCcSwitch({
  env = process.env,
  home = homedir(),
  persisted = '',
  host,
  shouldScanDisk = true,
} = {}) {
  const candidates = []
  const add = (path, source) => {
    if (!path || !existsSync(path)) return
    const existing = candidates.find((item) => samePath(item.path, path))
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source)
    } else candidates.push({ path: resolve(path), sources: [source] })
  }
  for (const value of [env.MAKERMIND_CCSWITCH_DB, persisted]) {
    if (value && existsSync(value)) add(value, value === persisted ? 'remembered' : 'environment')
  }
  if (candidates.length) {
    const scored = candidates
      .map((candidate) => ({ ...candidate, score: ccDatabaseScore(candidate.path, { env, home, persisted }) }))
      .filter((candidate) => Number.isFinite(candidate.score))
      .sort((left, right) => right.score - left.score)
    return { path: scored[0]?.path || '', candidates: scored }
  }
  if (shouldScanDisk && home && existsSync(home)) {
    const nearby = scanRootsForFiles([home], CC_SWITCH_DATABASE_NAMES, {
      maxDepth: 2,
      timeLimitMs: 700,
      maxDirectories: 5000,
    })
    for (const path of nearby) add(path, 'home-scan')
  }
  const machine = candidates.length
    ? { apps: [], drives: [], processes: [] }
    : host || (await scanWindowsHost())
  const primaryRoots = []
  const secondaryRoots = []
  const addRoot = (root) => {
    if (typeof root === 'string' && root.trim() && existsSync(root)) primaryRoots.push(resolve(root))
  }
  addRoot(home)
  if (env.APPDATA && existsSync(env.APPDATA)) secondaryRoots.push(resolve(env.APPDATA))
  if (env.LOCALAPPDATA && existsSync(env.LOCALAPPDATA)) secondaryRoots.push(resolve(env.LOCALAPPDATA))
  for (const app of machine.apps || []) {
    if (!CC_SWITCH_PRODUCT_PATTERN.test(String(app.DisplayName || app.displayName || ''))) continue
    if (app.InstallLocation || app.installLocation) addRoot(app.InstallLocation || app.installLocation)
  }
  const installed = catalogCandidates(machine, CC_SWITCH_EXECUTABLE_NAMES, CC_SWITCH_PRODUCT_PATTERN, env)
  for (const item of installed) {
    add(item.path.replace(/cc-?switch\.exe$/i, 'cc-switch.db'), 'installation')
    addRoot(dirname(item.path))
  }
  if (shouldScanDisk && candidates.length === 0) {
    let discovered = scanRootsForFiles(primaryRoots, CC_SWITCH_DATABASE_NAMES, {
      maxDepth: 2,
      timeLimitMs: 1200,
      maxDirectories: 8000,
    })
    if (!discovered.length && secondaryRoots.length) {
      discovered = scanRootsForFiles(secondaryRoots, CC_SWITCH_DATABASE_NAMES, {
        maxDepth: 3,
        timeLimitMs: 1000,
        maxDirectories: 8000,
      })
    }
    if (!discovered.length) {
      discovered = scanRootsForFiles(commonScanRoots(machine, env), CC_SWITCH_DATABASE_NAMES, {
        maxDepth: 4,
        timeLimitMs: 1800,
        maxDirectories: 18000,
      })
    }
    for (const path of discovered) add(path, 'disk-scan')
  }
  const scored = candidates
    .map((candidate) => ({
      ...candidate,
      score: ccDatabaseScore(candidate.path, { env, home, persisted }),
    }))
    .filter((candidate) => Number.isFinite(candidate.score) && candidate.score > 0)
    .sort((left, right) => right.score - left.score)
  return { path: scored[0]?.path || '', candidates: scored }
}

export async function isExecutableRunning(executablePath) {
  if (process.platform !== 'win32' || !executablePath) return false
  const image = basename(executablePath)
  try {
    const { stdout } = await runFile(
      'tasklist.exe',
      ['/FI', `IMAGENAME eq ${image}`, '/NH'],
      { windowsHide: true, timeout: 5000, maxBuffer: 256 * 1024 },
    )
    return stdout.toLowerCase().includes(image.toLowerCase())
  } catch {
    return false
  }
}

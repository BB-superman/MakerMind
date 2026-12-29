import { basename, extname } from 'node:path'

export function normalizeProjectPath(value) {
  return String(value || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function workspaceProjectId(uuid) {
  return 'workspace:' + String(uuid)
}

export function localProjectId(path) {
  return 'local:' + normalizeProjectPath(path)
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function localProjectName(path) {
  const name = basename(String(path || ''))
  const extension = extname(name)
  return extension ? name.slice(0, -extension.length) : name
}

export function importWorkspaceProjects(library, items, now = Date.now()) {
  const projects = library.map((entry) => ({ ...entry }))
  let imported = 0
  let updated = 0
  let skipped = 0
  const seen = new Set()
  for (const item of Array.isArray(items) ? items : []) {
    const uuid = cleanText(item?.uuid)
    const name = cleanText(item?.name)
    if (!uuid || !name || seen.has(uuid)) {
      skipped++
      continue
    }
    seen.add(uuid)
    let entry = projects.find(
      (candidate) =>
        candidate.edaProjectUuid === uuid || candidate.id === workspaceProjectId(uuid),
    )
    if (entry) {
      entry.name = name
      entry.teamName = cleanText(item.teamName)
      entry.teamUuid = cleanText(item.teamUuid)
      entry.folderPath = cleanText(item.folderPath)
      entry.lastModifiedAt = cleanText(item.lastModifiedAt) || entry.lastModifiedAt || ''
      updated++
      continue
    }
    projects.push({
      id: workspaceProjectId(uuid),
      source: 'workspace',
      edaProjectUuid: uuid,
      name,
      alias: '',
      teamName: cleanText(item.teamName),
      teamUuid: cleanText(item.teamUuid),
      folderPath: cleanText(item.folderPath),
      lastModifiedAt: cleanText(item.lastModifiedAt),
      pinned: false,
      addedAt: now,
      lastOpenedAt: 0,
      chatWorkspaceId: '',
    })
    imported++
  }
  return { projects, summary: { imported, updated, skipped } }
}

export function importLocalProjects(library, paths, now = Date.now()) {
  const projects = library.map((entry) => ({ ...entry }))
  let imported = 0
  let updated = 0
  let skipped = 0
  const seen = new Set()
  for (const rawPath of Array.isArray(paths) ? paths : []) {
    const localPath = cleanText(rawPath)
    const normalized = normalizeProjectPath(localPath)
    if (!localPath || !normalized || seen.has(normalized)) {
      skipped++
      continue
    }
    seen.add(normalized)
    let entry = projects.find(
      (candidate) =>
        (candidate.localPath && normalizeProjectPath(candidate.localPath) === normalized) ||
        candidate.id === localProjectId(localPath),
    )
    if (entry) {
      entry.localPath = localPath
      if (!entry.name) entry.name = localProjectName(localPath)
      updated++
      continue
    }
    projects.push({
      id: localProjectId(localPath),
      source: 'local',
      edaProjectUuid: '',
      localPath,
      name: localProjectName(localPath) || '本地工程',
      alias: '',
      teamName: '',
      teamUuid: '',
      folderPath: '',
      lastModifiedAt: '',
      pinned: false,
      addedAt: now,
      lastOpenedAt: 0,
      chatWorkspaceId: '',
    })
    imported++
  }
  return { projects, summary: { imported, updated, skipped } }
}

export function batchUpdateProjects(library, { ids, action, pinned, now = Date.now() }) {
  const selected = new Set(Array.isArray(ids) ? ids : [])
  let changed = 0
  let projects
  if (action === 'remove') {
    projects = library.filter((entry) => {
      if (!selected.has(entry.id)) return true
      changed++
      return false
    })
  } else {
    projects = library.map((entry) => {
      if (!selected.has(entry.id)) return entry
      changed++
      if (action === 'pin') return { ...entry, pinned: true }
      if (action === 'unpin') return { ...entry, pinned: false }
      if (action === 'refresh') return { ...entry, lastOpenedAt: entry.lastOpenedAt || now }
      return entry
    })
  }
  return { projects, changed }
}

export function refreshWorkspaceProjects(library, workspaceProjects) {
  const metadata = new Map(
    (Array.isArray(workspaceProjects) ? workspaceProjects : [])
      .filter((project) => cleanText(project?.uuid))
      .map((project) => [cleanText(project.uuid), project]),
  )
  let updated = 0
  const projects = library.map((entry) => {
    if (!entry.edaProjectUuid || !metadata.has(entry.edaProjectUuid)) return entry
    const source = metadata.get(entry.edaProjectUuid)
    updated++
    return {
      ...entry,
      name: cleanText(source.name) || entry.name,
      teamName: cleanText(source.teamName) || entry.teamName,
      teamUuid: cleanText(source.teamUuid) || entry.teamUuid,
      folderPath: cleanText(source.folderPath) || entry.folderPath,
      lastModifiedAt: cleanText(source.lastModifiedAt) || entry.lastModifiedAt,
    }
  })
  return { projects, updated }
}

export function rememberCurrentProject(
  library,
  { uuid, name, path, previousPath, draft = false },
  now = Date.now(),
) {
  const projectUuid = cleanText(uuid)
  const projectName = cleanText(name)
  const localPath = cleanText(path)
  const oldLocalPath = cleanText(previousPath)
  if (!projectUuid || !projectName) return { projects: library, changed: false, id: '' }
  let entry =
    library.find((candidate) => candidate.edaProjectUuid === projectUuid) ||
    (localPath
      ? library.find(
          (candidate) =>
            candidate.localPath &&
            normalizeProjectPath(candidate.localPath) === normalizeProjectPath(localPath),
        )
      : undefined) ||
    (oldLocalPath
      ? library.find(
          (candidate) =>
            candidate.localPath &&
            normalizeProjectPath(candidate.localPath) === normalizeProjectPath(oldLocalPath),
        )
      : undefined)
  if (!entry) {
    entry = {
      id: localPath ? localProjectId(localPath) : workspaceProjectId(projectUuid),
      source: localPath ? 'local' : 'workspace',
      edaProjectUuid: projectUuid,
      localPath,
      name: projectName,
      alias: '',
      teamName: '',
      teamUuid: '',
      folderPath: '',
      lastModifiedAt: '',
      pinned: false,
      addedAt: now,
      lastOpenedAt: now,
      chatWorkspaceId: '',
      draft: draft === true,
    }
    return { projects: [...library, entry], changed: true, id: entry.id }
  }
  let changed = false
  if (entry.name !== projectName) {
    entry = { ...entry, name: projectName }
    changed = true
  }
  if (projectUuid && entry.edaProjectUuid !== projectUuid) {
    entry = { ...entry, edaProjectUuid: projectUuid }
    changed = true
  }
  if (localPath && entry.localPath !== localPath) {
    entry = { ...entry, localPath }
    changed = true
  }
  if ((entry.draft === true) !== (draft === true)) {
    entry = { ...entry, draft: draft === true }
    changed = true
  }
  if (!changed) return { projects: library, changed: false, id: entry.id }
  return {
    projects: library.map((candidate) => (candidate.id === entry.id ? entry : candidate)),
    changed: true,
    id: entry.id,
  }
}

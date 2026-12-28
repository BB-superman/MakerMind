import { useSyncExternalStore } from 'react'
import type {
  MakerMindDesignStructure,
  MakerMindLiveDesign,
  MakerMindDesignComponent
} from './makermind-design'

export const MAKERMIND_REFERENCE_LIMIT = 12
export const MAKERMIND_REFERENCE_ERROR_EVENT = 'makermind:reference-error'

export type MakerMindChatReference =
  | {
      kind: 'project'
      key: string
      projectUuid: string
      name: string
      valid?: boolean
      invalidReason?: string
    }
  | {
      kind: 'board'
      key: string
      projectUuid: string
      boardId: string
      name: string
      valid?: boolean
      invalidReason?: string
    }
  | {
      kind: 'document'
      key: string
      projectUuid: string
      boardId: string
      documentId: string
      documentType: 'schematic' | 'pcb'
      name: string
      valid?: boolean
      invalidReason?: string
    }
  | {
      kind: 'component'
      key: string
      projectUuid: string
      boardId: string
      documentId: string
      documentType: 'schematic' | 'pcb'
      primitiveId: string
      ref: string
      name: string
      footprint: string
      manufacturerId?: string
      x?: number
      y?: number
      valid?: boolean
      invalidReason?: string
    }
  | {
      kind: 'net'
      key: string
      projectUuid: string
      boardId: string
      documentId: string
      documentType: 'pcb'
      name: string
      valid?: boolean
      invalidReason?: string
    }

let revision = 0
const referencesByScope = new Map<string, MakerMindChatReference[]>()
const cacheByScope = new Map<string, { revision: number; value: MakerMindChatReference[] }>()
const listeners = new Set<() => void>()
const visibleScopes = new Set<string>()
let activeScope = ''

function emit(): void {
  revision++
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function scopeSnapshot(scopeKey: string): MakerMindChatReference[] {
  const cached = cacheByScope.get(scopeKey)
  if (cached?.revision === revision) return cached.value
  const value = referencesByScope.get(scopeKey) || []
  cacheByScope.set(scopeKey, { revision, value })
  return value
}

export function useMakerMindChatReferences(scopeKey: string): MakerMindChatReference[] {
  return useSyncExternalStore(
    subscribe,
    () => scopeSnapshot(scopeKey),
    () => scopeSnapshot(scopeKey)
  )
}

export function setMakerMindVisibleChatScope(scopeKey: string, visible: boolean): void {
  if (visible) {
    visibleScopes.delete(scopeKey)
    visibleScopes.add(scopeKey)
    activeScope = scopeKey
  } else {
    visibleScopes.delete(scopeKey)
    activeScope = [...visibleScopes].at(-1) || ''
  }
  emit()
}

export function activeMakerMindChatScope(): string {
  return activeScope
}

function componentReference(
  snapshot: MakerMindDesignStructure,
  boardId: string,
  component: MakerMindDesignComponent
): MakerMindChatReference {
  const document = snapshot.currentDocument!
  return {
    kind: 'component',
    key: componentKey(snapshot.project!.uuid, boardId, document.id, component.primitiveId),
    projectUuid: snapshot.project!.uuid,
    boardId,
    documentId: document.id,
    documentType: document.type === 3 ? 'pcb' : 'schematic',
    primitiveId: component.primitiveId,
    ref: component.ref,
    name: component.name,
    footprint: component.footprint,
    ...(component.manufacturerId ? { manufacturerId: component.manufacturerId } : {}),
    ...(typeof component.x === 'number' ? { x: component.x } : {}),
    ...(typeof component.y === 'number' ? { y: component.y } : {}),
    valid: true
  }
}

function componentKey(
  projectUuid: string,
  boardId: string,
  documentId: string,
  primitiveId: string
): string {
  return `component:${projectUuid}:${boardId}:${documentId}:${primitiveId}`
}

export function referenceFromComponent(
  snapshot: MakerMindDesignStructure,
  boardId: string,
  component: MakerMindDesignComponent
): MakerMindChatReference {
  return componentReference(snapshot, boardId, component)
}

export function referenceFromNet(
  snapshot: MakerMindDesignStructure,
  boardId: string,
  name: string
): MakerMindChatReference {
  const document = snapshot.currentDocument!
  return {
    kind: 'net',
    key: `net:${snapshot.project!.uuid}:${boardId}:${document.id}:${name}`,
    projectUuid: snapshot.project!.uuid,
    boardId,
    documentId: document.id,
    documentType: 'pcb',
    name,
    valid: true
  }
}

export function referenceFromDocument(
  snapshot: MakerMindDesignStructure,
  boardId: string,
  documentId: string,
  name: string,
  documentType: 'schematic' | 'pcb'
): MakerMindChatReference {
  return {
    kind: 'document',
    key: `document:${snapshot.project!.uuid}:${boardId}:${documentId}`,
    projectUuid: snapshot.project!.uuid,
    boardId,
    documentId,
    documentType,
    name,
    valid: true
  }
}

export function referenceFromBoard(
  snapshot: MakerMindDesignStructure,
  boardId: string,
  name: string
): MakerMindChatReference {
  return {
    kind: 'board',
    key: `board:${snapshot.project!.uuid}:${boardId}`,
    projectUuid: snapshot.project!.uuid,
    boardId,
    name,
    valid: true
  }
}

export function toggleMakerMindReference(
  scopeKey: string,
  reference: MakerMindChatReference
): 'added' | 'removed' | 'limit' | 'unavailable' {
  if (!scopeKey) return 'unavailable'
  const current = referencesByScope.get(scopeKey) || []
  const existing = current.findIndex((item) => item.key === reference.key)
  if (existing >= 0) {
    const next = current.filter((_, index) => index !== existing)
    referencesByScope.set(scopeKey, next)
    emit()
    return 'removed'
  }
  if (current.length >= MAKERMIND_REFERENCE_LIMIT) return 'limit'
  referencesByScope.set(scopeKey, [...current, { ...reference, valid: true }])
  emit()
  return 'added'
}

export function removeMakerMindReference(scopeKey: string, key: string): void {
  const current = referencesByScope.get(scopeKey) || []
  const next = current.filter((item) => item.key !== key)
  if (next.length === current.length) return
  referencesByScope.set(scopeKey, next)
  emit()
}

export function clearMakerMindReferences(scopeKey: string): void {
  if (!referencesByScope.get(scopeKey)?.length) return
  referencesByScope.set(scopeKey, [])
  emit()
}

export function replaceMakerMindReferences(
  scopeKey: string,
  references: MakerMindChatReference[]
): void {
  referencesByScope.set(scopeKey, references)
  emit()
}

export function makerMindReferences(scopeKey: string): MakerMindChatReference[] {
  return scopeSnapshot(scopeKey)
}

function markInvalid(reference: MakerMindChatReference, reason: string): MakerMindChatReference {
  return { ...reference, valid: false, invalidReason: reason }
}

export function updateMakerMindReferencesFromSnapshot(
  scopeKey: string,
  snapshot: MakerMindLiveDesign
): void {
  const current = referencesByScope.get(scopeKey)
  if (!current?.length || !snapshot.project) return
  let changed = false
  const next = current.map((reference) => {
    if (reference.projectUuid !== snapshot.project?.uuid) {
      changed ||= reference.valid !== false
      return markInvalid(reference, '工程已切换')
    }
    if (reference.kind === 'project') {
      const updated = {
        ...reference,
        name: snapshot.project.name,
        valid: true,
        invalidReason: undefined
      }
      changed ||= JSON.stringify(updated) !== JSON.stringify(reference)
      return updated
    }
    const board = snapshot.boards.find((item) => item.id === reference.boardId)
    if (!board) {
      changed ||= reference.valid !== false
      return markInvalid(reference, '板已不存在')
    }
    if (reference.kind === 'board') {
      const updated = { ...reference, name: board.name, valid: true, invalidReason: undefined }
      changed ||= updated.name !== reference.name || reference.valid === false
      return updated
    }
    const active = snapshot.currentDocument
    if (!active || active.id !== reference.documentId) {
      changed ||= reference.valid !== false
      return markInvalid(reference, '已切换到其他文档')
    }
    if (reference.kind === 'document') {
      const updated = { ...reference, name: active.name, valid: true, invalidReason: undefined }
      changed ||= updated.name !== reference.name || reference.valid === false
      return updated
    }
    if (reference.kind === 'component') {
      const component = snapshot.components.find(
        (item) => item.primitiveId === reference.primitiveId
      )
      if (!component) {
        changed ||= reference.valid !== false
        return markInvalid(reference, '器件已不存在或被重新创建')
      }
      const updated: MakerMindChatReference = {
        ...reference,
        name: component.name,
        footprint: component.footprint,
        manufacturerId: component.manufacturerId || undefined,
        x: component.x,
        y: component.y,
        valid: true,
        invalidReason: undefined
      }
      changed ||=
        reference.name !== updated.name ||
        reference.footprint !== updated.footprint ||
        reference.manufacturerId !== updated.manufacturerId ||
        reference.x !== updated.x ||
        reference.y !== updated.y ||
        reference.valid === false
      return updated
    }
    if (!snapshot.nets.includes(reference.name)) {
      changed ||= reference.valid !== false
      return markInvalid(reference, '网络已不存在')
    }
    if (reference.valid === false) {
      changed = true
      return { ...reference, valid: true, invalidReason: undefined }
    }
    return reference
  })
  if (!changed) return
  referencesByScope.set(scopeKey, next)
  emit()
}

export function makerMindReferenceLabel(reference: MakerMindChatReference): string {
  if (reference.kind === 'component') {
    const prefix =
      reference.documentType === 'pcb'
        ? reference.name || reference.ref
        : reference.name || reference.ref
    return `${reference.ref} · ${prefix}${reference.footprint ? ` · ${reference.footprint}` : ''}`
  }
  if (reference.kind === 'net') return `网络 · ${reference.name}`
  if (reference.kind === 'document') {
    return `${reference.documentType === 'pcb' ? 'PCB' : '原理图'} · ${reference.name}`
  }
  return `${reference.kind === 'board' ? '板' : '工程'} · ${reference.name}`
}

export function makerMindReferenceTarget(reference: MakerMindChatReference) {
  if (reference.kind === 'component') {
    return {
      kind: 'component',
      projectUuid: reference.projectUuid,
      boardId: reference.boardId,
      documentId: reference.documentId,
      primitiveId: reference.primitiveId,
      ref: reference.ref
    }
  }
  if (reference.kind === 'net') {
    return {
      kind: 'net',
      projectUuid: reference.projectUuid,
      boardId: reference.boardId,
      documentId: reference.documentId,
      name: reference.name
    }
  }
  if (reference.kind === 'document') {
    return {
      kind: 'document',
      projectUuid: reference.projectUuid,
      boardId: reference.boardId,
      documentId: reference.documentId
    }
  }
  return null
}

export function reportMakerMindReferenceError(message: string): void {
  window.dispatchEvent(new CustomEvent(MAKERMIND_REFERENCE_ERROR_EVENT, { detail: message }))
}

export function appendMakerMindReferenceContext(prompt: string, context: string): string {
  const clean = context.trim()
  return clean ? `${prompt.trimEnd()}\n\n${clean}` : prompt
}

export function resetMakerMindReferencesForTests(): void {
  referencesByScope.clear()
  visibleScopes.clear()
  activeScope = ''
  cacheByScope.clear()
  revision++
}

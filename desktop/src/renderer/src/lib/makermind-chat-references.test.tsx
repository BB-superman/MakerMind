// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { MakerMindReferenceBar } from '@/components/native-chat/makermind/MakerMindReferenceBar'
import {
  activeMakerMindChatScope,
  makerMindReferences,
  referenceFromBoard,
  referenceFromComponent,
  referenceFromNet,
  resetMakerMindReferencesForTests,
  setMakerMindVisibleChatScope,
  toggleMakerMindReference,
  updateMakerMindReferencesFromSnapshot
} from './makermind-chat-references'
import type { MakerMindLiveDesign } from './makermind-design'

const originalMakerMind = window.makerMind
afterEach(() => {
  cleanup()
  window.makerMind = originalMakerMind
  resetMakerMindReferencesForTests()
})

function live(x = 150): MakerMindLiveDesign {
  return {
    project: { uuid: 'p1', name: 'Demo' },
    boards: [
      {
        id: 'b1',
        name: 'Board1',
        schematic: { id: 's1', name: 'S1', pages: [{ id: 'page1', name: 'P1' }] },
        pcb: { id: 'pcb1', name: 'PCB1' }
      }
    ],
    currentDocument: { id: 'pcb1', tabId: 'pcb1', type: 3, name: 'PCB1' },
    components: [
      {
        primitiveId: 'r1-id',
        ref: 'R1',
        name: '10k',
        manufacturerId: '',
        footprint: 'R0603',
        x,
        y: 150,
        rotation: 0
      }
    ],
    nets: ['RETURN'],
    preview: null,
    updatedAt: 1
  }
}

it('adds, deduplicates, updates and invalidates project-bound references', () => {
  window.makerMind = async () => undefined
  setMakerMindVisibleChatScope('agent-session:s1', true)
  expect(activeMakerMindChatScope()).toBe('agent-session:s1')
  const snapshot = live()
  const component = referenceFromComponent(snapshot, 'b1', snapshot.components[0])
  expect(toggleMakerMindReference('agent-session:s1', component)).toBe('added')
  expect(makerMindReferences('agent-session:s1')).toHaveLength(1)
  expect(toggleMakerMindReference('agent-session:s1', component)).toBe('removed')
  expect(makerMindReferences('agent-session:s1')).toHaveLength(0)
  toggleMakerMindReference('agent-session:s1', component)
  toggleMakerMindReference('agent-session:s1', referenceFromNet(snapshot, 'b1', 'RETURN'))
  toggleMakerMindReference('agent-session:s1', referenceFromBoard(snapshot, 'b1', 'Board1'))
  updateMakerMindReferencesFromSnapshot('agent-session:s1', live(205))
  const updated = makerMindReferences('agent-session:s1')
  expect(updated.find((item) => item.kind === 'component')).toMatchObject({ x: 205, valid: true })
  updateMakerMindReferencesFromSnapshot('agent-session:s1', {
    ...live(),
    project: { uuid: 'p2', name: 'Other' }
  })
  expect(makerMindReferences('agent-session:s1').every((item) => item.valid === false)).toBe(true)
})

it('renders removable and clearable reference pills in the native composer style', () => {
  window.makerMind = async () => undefined
  setMakerMindVisibleChatScope('scope', true)
  const snapshot = live()
  toggleMakerMindReference('scope', referenceFromComponent(snapshot, 'b1', snapshot.components[0]))
  toggleMakerMindReference('scope', referenceFromNet(snapshot, 'b1', 'RETURN'))
  render(<MakerMindReferenceBar scopeKey="scope" />)
  expect(screen.getByLabelText('聊天工程引用')).toBeTruthy()
  expect(screen.getByText('R1 · 10k · R0603')).toBeTruthy()
  expect(screen.getByText('网络 · RETURN')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '移除引用 R1 · 10k · R0603' }))
  expect(screen.queryByText('R1 · 10k · R0603')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '清空引用' }))
  expect(screen.queryByText('网络 · RETURN')).toBeNull()
})

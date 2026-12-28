// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindDesignWorkspace } from './MakerMindDesignWorkspace'
import {
  makerMindReferences,
  resetMakerMindReferencesForTests,
  setMakerMindVisibleChatScope
} from '@/lib/makermind-chat-references'

const originalMakerMind = window.makerMind
afterEach(() => {
  cleanup()
  window.makerMind = originalMakerMind
  resetMakerMindReferencesForTests()
})

function snapshot(x: number) {
  return {
    project: { uuid: 'p1', name: 'Live fixture', path: 'D:/Live.eprj3' },
    boards: [
      {
        id: 'board-1',
        name: 'Board1',
        schematic: {
          id: 'sch-1',
          name: 'Schematic1',
          pages: [{ id: 'page-1', name: 'P1' }]
        },
        pcb: { id: 'pcb-1', name: 'PCB1' }
      }
    ],
    currentDocument: { id: 'pcb-1', tabId: 'pcb-1', type: 3, name: 'PCB1' },
    components: [
      {
        primitiveId: 'pcb-r1',
        ref: 'R1',
        name: '10k',
        manufacturerId: '',
        footprint: 'R0603',
        x,
        y: 150,
        rotation: 0
      }
    ],
    nets: ['GND', 'VCC'],
    preview: { mime: 'image/png', base64: 'aGVsbG8=', bytes: 5 },
    updatedAt: Date.now()
  }
}

it('adds precise chat references from table and nets, shows EDA selection and focuses EDA on demand', async () => {
  window.makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') {
      return {
        ...snapshot(160),
        selection: {
          documentId: 'pcb-1',
          primitiveIds: ['pcb-r1'],
          componentRefs: ['R1'],
          updatedAt: 1
        }
      }
    }
    if (operation === 'eda-focus-object') return { selected: true, zoomed: true, activated: true }
    return null
  })
  setMakerMindVisibleChatScope('agent-session:test', true)
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(screen.getByText('EDA')).toBeTruthy()
  fireEvent.click(screen.getByText('R1'))
  expect(makerMindReferences('agent-session:test').some((item) => item.kind === 'component')).toBe(
    true
  )
  fireEvent.click(screen.getByRole('tab', { name: '网络' }))
  fireEvent.click(screen.getByRole('button', { name: 'VCC' }))
  expect(makerMindReferences('agent-session:test').some((item) => item.kind === 'net')).toBe(true)
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  fireEvent.doubleClick(screen.getByText('R1'))
  await waitFor(() =>
    expect(window.makerMind).toHaveBeenCalledWith('eda-focus-object', {
      target: expect.objectContaining({
        kind: 'component',
        primitiveId: 'pcb-r1',
        ref: 'R1'
      })
    })
  )
})

it('shows the official live image, component values, PCB coordinates and updates on refresh', async () => {
  let current = snapshot(160)
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return current
    return null
  })
  window.makerMind = makerMind
  const { container } = render(<MakerMindDesignWorkspace />)

  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(screen.getByText('R1')).toBeTruthy()
  expect(screen.getByText('160.00')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '网络' }))
  expect(screen.getByText('GND')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(container.querySelector('img')?.getAttribute('src')).toContain('data:image/png;base64,')

  current = snapshot(205)
  act(() => {
    fireEvent.click(screen.getByAltText('PCB1 实时画面'))
  })
  await waitFor(() => expect(screen.getByText('205.00')).toBeTruthy())
  const row = screen.getByText('R1').closest('tr')
  expect(row?.className).toContain('bg-accent')
})

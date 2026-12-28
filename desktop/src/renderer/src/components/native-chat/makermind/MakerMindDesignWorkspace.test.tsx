// @vitest-environment happy-dom

import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { requestMakerMindDesignRefresh } from '@/lib/makermind-design'
import { MakerMindDesignWorkspace } from './MakerMindDesignWorkspace'

const originalMakerMind = window.makerMind
afterEach(() => {
  cleanup()
  window.makerMind = originalMakerMind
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

it('shows the official live image, component values, PCB coordinates and updates on refresh', async () => {
  let current = snapshot(160)
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return current
    return null
  })
  window.makerMind = makerMind
  const { container } = render(<MakerMindDesignWorkspace />)

  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(screen.getByText('R1')).toBeTruthy()
  expect(screen.getByText('160.00')).toBeTruthy()
  expect(screen.getByText('GND')).toBeTruthy()
  expect(container.querySelector('img')?.getAttribute('src')).toContain('data:image/png;base64,')

  current = snapshot(205)
  act(() => requestMakerMindDesignRefresh())
  await waitFor(() => expect(screen.getByText('205.00')).toBeTruthy())
  const row = screen.getByText('R1').closest('tr')
  expect(row?.className).toContain('bg-accent')
})

// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindDesignTree } from './MakerMindDesignTree'

afterEach(cleanup)

const boards = [
  {
    id: 'board-1',
    name: 'Board1',
    schematic: {
      id: 'sch-1',
      name: 'Schematic1',
      pages: [
        { id: 'page-1', name: 'P1' },
        { id: 'page-2', name: 'P2' }
      ]
    },
    pcb: { id: 'pcb-1', name: 'PCB1' }
  }
]

it('renders the real board, schematic pages and PCB hierarchy and opens a clicked document', () => {
  const onOpen = vi.fn()
  render(
    <MakerMindDesignTree
      boards={boards}
      currentDocument={{ id: 'page-1', tabId: 'page-1', type: 1, name: 'P1' }}
      busyId=""
      onOpen={onOpen}
    />
  )
  expect(screen.getByRole('tree', { name: '板子、原理图和 PCB' })).toBeTruthy()
  expect(screen.getByText('Board1')).toBeTruthy()
  expect(screen.getByText('Schematic1')).toBeTruthy()
  expect(screen.getByText('P1')).toBeTruthy()
  expect(screen.getByText('P2')).toBeTruthy()
  expect(screen.getByText('PCB1')).toBeTruthy()

  fireEvent.click(screen.getByText('P2'))
  fireEvent.click(screen.getByText('PCB1'))
  expect(onOpen.mock.calls.map(([id]) => id)).toEqual(['page-2', 'pcb-1'])
})

it('can collapse a board and then expand it again', () => {
  render(<MakerMindDesignTree boards={boards} currentDocument={null} busyId="" onOpen={() => {}} />)
  fireEvent.click(screen.getByText('Board1'))
  expect(screen.queryByText('Schematic1')).toBeNull()
  fireEvent.click(screen.getByText('Board1'))
  expect(screen.getByText('Schematic1')).toBeTruthy()
})

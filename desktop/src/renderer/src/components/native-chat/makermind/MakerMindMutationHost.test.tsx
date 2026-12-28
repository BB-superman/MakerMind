// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindMutationHost } from './MakerMindMutationHost'

const originalMakerMind = window.makerMind

afterEach(() => {
  cleanup()
  window.makerMind = originalMakerMind
})

function transaction(state: 'proposed' | 'verified' | 'rolledBack') {
  return {
    id: 'plan-12345678',
    state,
    projectName: 'Controlled fixture',
    sourcePath: 'D:/Tests/Controlled.eprj3',
    candidatePath: state === 'verified' ? 'D:/workcopies/plan/candidate/Controlled.eprj3' : '',
    operation: {
      kind: 'schematic.setComponentName' as const,
      ref: 'R1',
      expected: '10k',
      value: '20k'
    },
    target: {
      documentType: '原理图',
      documentName: 'P1',
      ref: 'R1'
    },
    before: { name: '10k' },
    expectedAfter: { name: '20k' },
    ...(state === 'verified'
      ? {
          reopenedAfter: { name: '20k' },
          changedFiles: ['index.eprj3', 'sch/P1.esch2'],
          semanticDiff: { unexpected: [] }
        }
      : {}),
    error: undefined
  }
}

it('shows before and after, applies only after confirmation and reports reopened result', async () => {
  const proposed = transaction('proposed')
  const verified = transaction('verified')
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'mutation:get') return [proposed]
    if (operation === 'mutation:apply') return verified
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindMutationHost />)

  expect(await screen.findByRole('heading', { name: '确认工程变更计划' })).toBeTruthy()
  expect(screen.getAllByText('10k').length).toBeGreaterThan(0)
  expect(screen.getAllByText('20k').length).toBeGreaterThan(0)
  expect(screen.getByText(/原工程不会修改/)).toBeTruthy()
  expect(makerMind).not.toHaveBeenCalledWith('mutation:apply', expect.anything())

  fireEvent.click(screen.getByRole('button', { name: '在副本中应用' }))
  expect(await screen.findByRole('heading', { name: '工程变更已在副本中验证' })).toBeTruthy()
  expect(screen.getByText('重开后读取：20k')).toBeTruthy()
  expect(makerMind).toHaveBeenCalledWith('mutation:apply', { id: proposed.id })
})

it('cancels a proposed plan without applying it', async () => {
  const proposed = transaction('proposed')
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'mutation:get') return [proposed]
    if (operation === 'mutation:rollback') return { ...proposed, state: 'discarded' }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindMutationHost />)
  await screen.findByRole('heading', { name: '确认工程变更计划' })
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith('mutation:rollback', { id: proposed.id })
  )
  expect(makerMind).not.toHaveBeenCalledWith('mutation:apply', expect.anything())
})

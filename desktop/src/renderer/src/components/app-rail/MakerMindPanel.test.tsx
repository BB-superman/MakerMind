// @vitest-environment happy-dom
import { cleanup, render, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindPanel } from './MakerMindPanel'
const original = window.makerMind
afterEach(() => {
  cleanup()
  window.makerMind = original
})
it('does not restore a checkpoint before explicit confirmation', async () => {
  const api = vi.fn(async (op: string) =>
    op === 'rail-status'
      ? { path: 'a', changes: [{ id: 'tx', checkpoint: { id: 'cp', name: '测试基线' } }] }
      : { state: 'rolledBack' }
  )
  window.makerMind = api
  render(<MakerMindPanel page="mmChanges" />)
  fireEvent.click(await screen.findByText('恢复检查点'))
  expect(api.mock.calls.every(([op]) => op === 'rail-status')).toBe(true)
  fireEvent.click(screen.getByText('确认'))
  await waitFor(() => expect(api).toHaveBeenCalledWith('checkpoint-restore', { id: 'cp' }))
})
it('opens a check without running an EDA operation', async () => {
  const api = vi.fn(async () => ({ project: 'demo', uuid: 'a' }))
  window.makerMind = api
  const event = vi.fn()
  window.addEventListener('mm:inspect', event, { once: true })
  render(<MakerMindPanel page="mmReview" />)
  await screen.findByText('demo')
  fireEvent.click(screen.getByText('电路仿真'))
  expect(event).toHaveBeenCalledOnce()
  expect(api).toHaveBeenCalledTimes(1)
})
it('blocks recipes requiring external device binding', async () => {
  window.makerMind = async (op) =>
    op === 'rail-status'
      ? {}
      : op === 'skills-list'
        ? []
        : [{ id: 'a', source: {}, constraints: { requiresDeviceBinding: true } }]
  render(<MakerMindPanel page="mmModules" />)
  await screen.findByText(/需要外部器件绑定/)
  expect(screen.queryByText('创建独立候选')).toBeNull()
})

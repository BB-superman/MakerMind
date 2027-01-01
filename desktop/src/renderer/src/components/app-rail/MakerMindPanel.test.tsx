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
    op === 'project-versions' ? {versions: []} : op === 'rail-status'
      ? { path: 'a', changes: [{ id: 'tx', checkpoint: { id: 'cp', name: '测试基线' } }] }
      : { state: 'rolledBack' }
  )
  window.makerMind = api
  render(<MakerMindPanel page="mmChanges" />)
  fireEvent.click(await screen.findByText('恢复检查点'))
  expect(api.mock.calls.every(([op]) => op === 'rail-status' || op === 'project-versions')).toBe(true)
  fireEvent.click(screen.getByText('确认'))
  await waitFor(() => expect(api).toHaveBeenCalledWith('checkpoint-restore', { id: 'cp' }))
})
it('resumes the original product task without an open project', async () => {
  const productTasks = [{
    id: 'board-a', kind: 'climate-build', projectName: '温湿度计', state: 'interrupted',
    progress: { completed: 2, total: 5, percent: 40, message: '等待布线' }, canResume: true
  }]
  const api = vi.fn(async (op: string) =>
    op === 'rail-status' ? { queue: [], productTasks } : op === 'plan-get' ? undefined : { state: 'running' }
  )
  window.makerMind = api
  render(<MakerMindPanel page="mmTasks" />)
  await screen.findByText(/等待布线/)
  fireEvent.click(screen.getByRole('button', { name: '继续' }))
  fireEvent.click(screen.getByRole('button', { name: '确认' }))
  await waitFor(() => expect(api).toHaveBeenCalledWith('task-resume', { id: 'board-a' }))
})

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
it('loads the extension market on demand and shows registered menu locations', async () => {
  const item = { id: 'example', version: '2.0.0', name: '工程评分' }
  const api = vi.fn(async (op: string) => {
    if (op === 'market-list') return {
      session: 'test', items: [item], installed: [{ ...item, version: '1.0.0', menus: ['PCB · 评分'] }]
    }
    if (op === 'skills-list') return [{ id: 'skill', name: '板级检查', enabled: false }]
    if (op === 'block-list') return []
    return {}
  })
  window.makerMind = api
  render(<MakerMindPanel page="mmModules" />)
  fireEvent.click(screen.getByRole('button', { name: 'Skill' }))
  await screen.findByText(/Skill · 板级检查/)
  expect(api.mock.calls.some(([op]) => op === 'market-list')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '嘉立创扩展' }))
  await screen.findByText('打开 PCB · 评分')
  expect(screen.getByText(/版本不同/)).toBeTruthy()
  expect(screen.queryByText('安装到当前 EDA 会话')).toBeNull()
  expect(screen.queryByLabelText('GitHub Skill 地址')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '专业工具' }))
  expect(screen.getByText('管理 MCP 服务')).toBeTruthy()
  expect(api.mock.calls.some(([op]) => op === 'market-install')).toBe(false)
})

it('searches beyond the current extension page and resets pagination', async () => {
  const items = Array.from({ length: 51 }, (_, i) => ({ id: String(i), name: '测试扩展' + i, version: '1.0.0' }))
  window.makerMind = vi.fn(async (op: string) => {
    if (op === 'market-list') return { session: '', items, installed: [], notice: '' }
    if (op === 'skills-list' || op === 'block-list') return []
    return {}
  })
  render(<MakerMindPanel page="mmModules" />)
  fireEvent.click(screen.getByRole('button', { name: '嘉立创扩展' }))
  fireEvent.click(await screen.findByRole('button', { name: '下一页' }))
  expect(screen.getByText('测试扩展20 · 1.0.0')).toBeTruthy()
  expect(screen.queryByText('测试扩展50 · 1.0.0')).toBeNull()
  const search = screen.getByLabelText('搜索嘉立创扩展')
  fireEvent.change(search, { target: { value: '测试扩展50' } })
  expect(screen.getByText('测试扩展50 · 1.0.0')).toBeTruthy()
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.getByText('匹配 51 项 · 第 1/3 页')).toBeTruthy()
})

it('loads author guidance on demand and disables an incompatible release', async () => {
  const api = vi.fn(async (op: string) => {
    if (op === 'market-list') return {
      session: 'active', items: [{ id: 'ext', name: '测试', version: '1.0.0' }], installed: []
    }
    if (op === 'market-detail') return {
      state: 'mismatch', range: '^5.0.0', current: '4.1.140', menus: ['PCB · 布线'], readme: '先打开 PCB 文档'
    }
    if (op === 'skills-list' || op === 'block-list') return []
    return {}
  })
  window.makerMind = api
  render(<MakerMindPanel page="mmModules" />)
  fireEvent.click(screen.getByRole('button', { name: '嘉立创扩展' }))
  const button = await screen.findByText('兼容性与用法')
  expect(api.mock.calls.some(([op]) => op === 'market-detail')).toBe(false)
  fireEvent.click(button)
  await screen.findByText('PCB · 布线')
  expect(screen.getByText('安装到当前 EDA 会话').closest('button')?.disabled).toBe(true)
  fireEvent.click(screen.getByText('作者使用说明'))
  expect(screen.getByText('先打开 PCB 文档')).toBeTruthy()
  expect(api.mock.calls.some(([op]) => op === 'market-install')).toBe(false)
})

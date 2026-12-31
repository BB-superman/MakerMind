// @vitest-environment happy-dom
import { it, expect } from 'vitest'
import { history, projectQueue, projectPhases, duration } from './design-projection'
import {
  selectProjectLayout,
  makerMindWorkbenchLayout,
  updateMakerMindWorkbenchLayout
} from '@/lib/makermind-workbench-layout'

it('keeps only the latest transaction in this project and does not infer signoff', () => {
  const task = {
    id: 'task',
    transactionId: 'change',
    updatedAt: 8,
    state: 'cancelled',
    stage: 'cancelled'
  }
  const rail = {
    path: 'a',
    uuid: 'one',
    changes: [{ id: 'change' }],
    queue: [
      task,
      { ...task, updatedAt: 1, state: 'running' },
      { ...task, id: 'other', transactionId: 'foreign' }
    ]
  }
  expect(projectQueue({ uuid: 'two' }, rail)).toEqual([])
  expect(projectQueue({ uuid: 'one', path: 'copy' }, rail)).toEqual([])
  const queue = projectQueue({ uuid: 'one' }, rail)
  expect(queue).toEqual([task])
  const stages = projectPhases({ uuid: 'one', simulation: 'passed', review: 'failed' }, queue, {
    uuid: 'two',
    scope: 'other',
    taskId: 'task',
    stage: 'generated',
    running: false
  })
  expect(stages.get('EDA')).toBe('已打开')
  expect(stages.get('电路')).toContain('已取消')
  expect(stages.get('检查')).toBe('体检失败')
  expect(stages.get('仿真')).toBe('通过')
  expect(stages.has('交付')).toBe(false)
})

it('orders and deduplicates audit markers without exposing payloads across sessions or tasks', () => {
  const start = {
    id: 'a',
    transactionId: 'session',
    taskId: 'one',
    type: 'wish.started',
    timestamp: 20,
    message: 'private'
  }
  const end = { ...start, id: 'b', type: 'wish.failed', timestamp: 50 }
  const events = history(
    [
      end,
      start,
      end,
      { ...end, id: 'c', transactionId: 'other' },
      { ...end, id: 'd', taskId: 'two' }
    ],
    'session',
    'one'
  )
  expect(events.map((item) => item.at)).toEqual([20, 50])
  expect(JSON.stringify(events)).not.toContain('private')
  expect(duration(50, 20)).toBe('耗时不可用')
  expect(duration(0, 1200)).toBe('1.2 秒')
})

it('does not treat interrupted or unknown generation as completion', () => {
  const session = { uuid: 'one', scope: 's', taskId: 't', stage: 'interrupted', running: false }
  expect(projectPhases({ uuid: 'one' }, [], session).get('EDA')).toContain('已中断')
  expect(projectPhases({ uuid: 'one' }, [], { ...session, stage: 'idle' }).get('EDA')).toBe(
    '已打开'
  )
  expect(
    projectPhases({ uuid: 'one' }, [], { ...session, stage: 'building', running: true }).get('电路')
  ).toBe('构建设计中')
  expect(projectPhases({}, []).size).toBe(0)
})

it('restores each project without inheriting home or hiding both panes', () => {
  selectProjectLayout()
  updateMakerMindWorkbenchLayout({ designOpen: false })
  selectProjectLayout({ uuid: 'a' })
  updateMakerMindWorkbenchLayout({ chatOnLeft: false, chatOpen: false, chatWidth: 407 })
  selectProjectLayout({ uuid: 'b' })
  expect(makerMindWorkbenchLayout()).toMatchObject({
    chatOnLeft: true,
    chatOpen: true,
    designOpen: true
  })
  selectProjectLayout({ uuid: 'a' })
  expect(makerMindWorkbenchLayout()).toMatchObject({
    chatOnLeft: false,
    chatOpen: false,
    chatWidth: 407
  })
  updateMakerMindWorkbenchLayout({ designOpen: false })
  expect(makerMindWorkbenchLayout().chatOpen).toBe(true)
  selectProjectLayout()
  window.localStorage.clear()
})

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

it('shows every ChangeSet item and restores its verified baseline by checkpoint id', async () => {
  const changes = [
    {
      operation: {
        kind: 'schematic.setComponentName' as const,
        ref: 'R1',
        expected: '10k',
        value: '20k'
      },
      target: { documentType: '原理图', documentName: 'P1', ref: 'R1' },
      before: { name: '10k' },
      expectedAfter: { name: '20k' }
    },
    {
      operation: { kind: 'pcb.moveComponentBy' as const, ref: 'R2', dx: 15, dy: -5 },
      target: { documentType: 'PCB', documentName: 'PCB1', ref: 'R2' },
      before: { x: 350, y: 150 },
      expectedAfter: { x: 365, y: 145 }
    }
  ]
  const proposed = {
    id: 'change-set-12345678',
    state: 'proposed' as const,
    projectName: 'Controlled fixture',
    sourcePath: 'D:/Tests/Controlled.eprj3',
    candidatePath: '',
    operation: changes[0].operation,
    target: changes[0].target,
    operations: changes.map((item) => item.operation),
    changes,
    changeCount: 2,
    before: changes[0].before,
    expectedAfter: changes[0].expectedAfter,
    checkpoint: {
      id: 'cp-change-set-12345678',
      transactionId: 'change-set-12345678',
      name: '共同基线',
      state: 'available',
      baselineFingerprint: 'baseline-hash',
      fileCount: 5
    }
  }
  const verified = {
    ...proposed,
    state: 'verified' as const,
    candidatePath: 'D:/workcopies/change-set/candidate/Controlled.eprj3',
    completedOperations: 2,
    changes: changes.map((item) =>
      item.operation.kind === 'schematic.setComponentName'
        ? { ...item, reopenedAfter: { name: '20k' } }
        : { ...item, reopenedAfter: { x: 365, y: 145 } }
    ),
    reopenedChanges: changes.map((item) =>
      item.operation.kind === 'schematic.setComponentName'
        ? { ...item, reopenedAfter: { name: '20k' } }
        : { ...item, reopenedAfter: { x: 365, y: 145 } }
    ),
    changedFiles: ['index.eprj3', 'sch/P1.esch2', 'pcb/PCB1.epcb2'],
    semanticDiff: {
      expected: [
        { path: 'schematic.sch-1.components.R1.name', before: '10k', after: '20k' },
        { path: 'pcb.pcb-1.components.R2.x', before: 350, after: 365 },
        { path: 'pcb.pcb-1.components.R2.y', before: 150, after: 145 }
      ],
      actual: [
        { path: 'schematic.sch-1.components.R1.name', before: '10k', after: '20k' },
        { path: 'pcb.pcb-1.components.R2.x', before: 350, after: 365 },
        { path: 'pcb.pcb-1.components.R2.y', before: 150, after: 145 }
      ],
      unexpected: [],
      matched: true
    }
  }
  const restored = {
    checkpoint: { ...proposed.checkpoint, restoreCount: 1 },
    transaction: { ...verified, state: 'rolledBack' as const }
  }
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'mutation:get') return [proposed]
    if (operation === 'mutation:apply') return verified
    if (operation === 'checkpoint-restore') return restored
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindMutationHost />)

  expect(await screen.findByRole('heading', { name: '确认 2 项工程变更计划' })).toBeTruthy()
  expect(screen.getByText('修改原理图器件显示值 · R1')).toBeTruthy()
  expect(screen.getByText('移动 PCB 器件 · R2')).toBeTruthy()
  expect(screen.getByText('共同基线 · cp-change-set-12345678')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '在副本中应用 2 项' }))
  expect(await screen.findByRole('heading', { name: '工程变更已在副本中验证' })).toBeTruthy()
  expect(screen.getByText('重开后读取：20k')).toBeTruthy()
  expect(screen.getByText('重开后读取：X 365 · Y 145')).toBeTruthy()
  expect(screen.getByText(/计划 3 项，回读 3 项，计划外 0 项/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '恢复检查点' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith('checkpoint-restore', {
      id: 'cp-change-set-12345678'
    })
  )
})

it('shows real persistent task progress and cancels the active task', async () => {
  const changes = [
    {
      operation: {
        kind: 'schematic.setComponentName' as const,
        ref: 'R1',
        expected: '10k',
        value: '20k'
      },
      target: { documentType: '原理图', documentName: 'P1', ref: 'R1' },
      before: { name: '10k' },
      expectedAfter: { name: '20k' }
    },
    {
      operation: { kind: 'pcb.moveComponentBy' as const, ref: 'R2', dx: 10, dy: 5 },
      target: { documentType: 'PCB', documentName: 'PCB1', ref: 'R2' },
      before: { x: 350, y: 150 },
      expectedAfter: { x: 360, y: 155 }
    }
  ]
  const applying = {
    id: 'change-set-running',
    state: 'applying' as const,
    projectName: 'Controlled fixture',
    sourcePath: 'D:/Tests/Controlled.eprj3',
    candidatePath: 'D:/workcopies/running/candidate/Controlled.eprj3',
    operations: changes.map((item) => item.operation),
    targets: changes.map((item) => item.target),
    changes,
    changeCount: 2,
    checkpoint: {
      id: 'cp-running',
      transactionId: 'change-set-running',
      name: '运行基线',
      state: 'available',
      baselineFingerprint: 'baseline',
      fileCount: 5
    }
  }
  const runningTask = {
    id: 'task-running',
    kind: 'change-set-apply',
    title: '应用 2 项工程变更',
    transactionId: applying.id,
    projectName: applying.projectName,
    state: 'running' as const,
    stage: 'applying',
    progress: { completed: 1, total: 2, percent: 52, message: '第 1 / 2 项已保存', updatedAt: 1 },
    attempts: 1,
    resumeCount: 0,
    retryCount: 0,
    reapplyCount: 0,
    canCancel: true,
    canResume: false,
    canRetry: false,
    canReapply: false
  }
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'mutation:get') return [applying]
    if (operation === 'task-list') return [runningTask]
    if (operation === 'task-cancel') return { ...runningTask, state: 'cancelling', canCancel: true }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindMutationHost />)

  expect(await screen.findByRole('heading', { name: '正在执行 2 项工程变更' })).toBeTruthy()
  expect(screen.getByRole('progressbar', { name: '工程变更任务进度' }).getAttribute('aria-valuenow')).toBe('52')
  expect(screen.getByText('第 1 / 2 项已保存')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '取消任务' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('task-cancel', { id: 'task-running' }))
  expect(await screen.findByText(/当前官方调用结束后不会继续后续阶段/)).toBeTruthy()
})

it('continues a cancelled task from progress and makes reapply idempotent', async () => {
  const changes = [
    {
      operation: {
        kind: 'schematic.setComponentName' as const,
        ref: 'R1',
        expected: '10k',
        value: '20k'
      },
      target: { documentType: '原理图', documentName: 'P1', ref: 'R1' },
      before: { name: '10k' },
      expectedAfter: { name: '20k' }
    }
  ]
  let transactionState: 'failed' | 'verified' = 'failed'
  let taskState: 'cancelled' | 'completed' = 'cancelled'
  const baseTransaction = {
    id: 'change-set-cancelled',
    projectName: 'Controlled fixture',
    sourcePath: 'D:/Tests/Controlled.eprj3',
    candidatePath: 'D:/workcopies/cancelled/candidate/Controlled.eprj3',
    operations: changes.map((item) => item.operation),
    targets: changes.map((item) => item.target),
    changes,
    changeCount: 1,
    before: { name: '10k' },
    expectedAfter: { name: '20k' },
    checkpoint: {
      id: 'cp-cancelled',
      transactionId: 'change-set-cancelled',
      name: '恢复基线',
      state: 'available',
      baselineFingerprint: 'baseline',
      fileCount: 5
    }
  }
  const baseTask = {
    id: 'task-cancelled',
    kind: 'change-set-apply',
    title: '应用 1 项工程变更',
    transactionId: baseTransaction.id,
    projectName: baseTransaction.projectName,
    stage: 'applying',
    progress: { completed: 0, total: 1, percent: 15, message: '任务已取消', updatedAt: 1 },
    attempts: 1,
    resumeCount: 0,
    retryCount: 0,
    reapplyCount: 0,
    error: { code: 'CANCELLED', message: '任务已取消，未继续后续阶段' },
    canCancel: false,
    canResume: true,
    canRetry: true,
    canReapply: true
  }
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'mutation:get') {
      return [{ ...baseTransaction, state: transactionState, completedOperations: transactionState === 'verified' ? 1 : 0 }]
    }
    if (operation === 'task-list') {
      return [
        {
          ...baseTask,
          state: taskState,
          progress:
            taskState === 'completed'
              ? { completed: 1, total: 1, percent: 100, message: '任务完成并已回读验证', updatedAt: 2 }
              : baseTask.progress,
          canResume: taskState === 'cancelled',
          canRetry: taskState === 'cancelled',
          canReapply: true,
          error: taskState === 'completed' ? undefined : baseTask.error
        }
      ]
    }
    if (operation === 'task-resume') {
      taskState = 'completed'
      transactionState = 'verified'
      return {
        ...baseTask,
        state: 'running',
        resumeCount: 1,
        canResume: false,
        canRetry: false,
        canReapply: false
      }
    }
    if (operation === 'task-reapply') {
      return {
        status: 'already_applied',
        task: {
          ...baseTask,
          state: 'completed',
          reapplyCount: 1,
          progress: { completed: 1, total: 1, percent: 100, message: '任务完成并已回读验证', updatedAt: 3 }
        }
      }
    }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindMutationHost />)

  expect(await screen.findByRole('heading', { name: '工程变更失败，原工程未被修改' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '继续任务' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('task-resume', { id: 'task-cancelled' }))
  expect(await screen.findByRole('heading', { name: '工程变更已在副本中验证' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '重新应用' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('task-reapply', { id: 'task-cancelled' }))
  expect(await screen.findByText('该任务已经完成，MakerMind 没有重复执行副作用')).toBeTruthy()
})

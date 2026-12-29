import { useCallback, useEffect, useMemo, useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogError } from '@/components/ui/dialog-parts'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'

type ChangeOperation =
  | {
      kind: 'schematic.setComponentName'
      ref: string
      expected: string
      value: string
    }
  | {
      kind: 'pcb.moveComponentBy'
      ref: string
      dx: number
      dy: number
    }

type MutationTarget = {
  documentType: string
  documentName: string
  ref: string
  before?: Record<string, unknown>
  expectedAfter?: Record<string, unknown>
}

type MutationChange = {
  operation: ChangeOperation
  target: MutationTarget
  before: Record<string, unknown>
  expectedAfter: Record<string, unknown>
  reopenedAfter?: Record<string, unknown>
}

type ProjectCheckpoint = {
  id: string
  transactionId: string
  name: string
  state: string
  baselineFingerprint: string
  fileCount: number
  restoredAt?: number
  restoredFingerprint?: string
  restoreCount?: number
}

type SemanticChange = {
  path: string
  before: unknown
  after: unknown
}

type MutationTransaction = {
  id: string
  state:
    | 'proposed'
    | 'copying'
    | 'applying'
    | 'verifying'
    | 'verified'
    | 'failed'
    | 'interrupted'
    | 'rolledBack'
    | 'discarded'
  projectName: string
  sourcePath: string
  candidatePath: string
  operation?: ChangeOperation
  operations?: ChangeOperation[]
  target?: MutationTarget
  targets?: MutationTarget[]
  changes?: MutationChange[]
  changeCount?: number
  before?: Record<string, unknown>
  expectedAfter?: Record<string, unknown>
  reopenedAfter?: Record<string, unknown>
  reopenedChanges?: MutationChange[]
  changedFiles?: string[]
  checkpoint?: ProjectCheckpoint
  confirmation?: { confirmedAt: number; confirmedBy: string }
  completedOperations?: number
  partialApplication?: { completed: number; total: number }
  semanticDiff?: {
    expected?: SemanticChange[]
    actual?: SemanticChange[]
    unexpected?: SemanticChange[]
    matched?: boolean
  }
  error?: { code: string; message: string }
}

function valueText(value: unknown): string {
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(3)
  if (value === null || value === undefined || value === '') return '空'
  return String(value)
}

function operationTitle(operation: ChangeOperation): string {
  return operation.kind === 'schematic.setComponentName' ? '修改原理图器件显示值' : '移动 PCB 器件'
}

function beforeAfter(change: MutationChange): { before: string; after: string } {
  if (change.operation.kind === 'schematic.setComponentName') {
    return {
      before: valueText(change.before.name),
      after: valueText(change.expectedAfter.name)
    }
  }
  return {
    before: `X ${valueText(change.before.x)} · Y ${valueText(change.before.y)}`,
    after: `X ${valueText(change.expectedAfter.x)} · Y ${valueText(change.expectedAfter.y)}`
  }
}

function reopenedText(change: MutationChange): string {
  const reopened = change.reopenedAfter || {}
  return change.operation.kind === 'schematic.setComponentName'
    ? `重开后读取：${valueText(reopened.name)}`
    : `重开后读取：X ${valueText(reopened.x)} · Y ${valueText(reopened.y)}`
}

function transactionChanges(transaction: MutationTransaction): MutationChange[] {
  if (Array.isArray(transaction.changes) && transaction.changes.length) {
    return transaction.changes
  }
  const operations =
    transaction.operations || (transaction.operation ? [transaction.operation] : [])
  const targets = transaction.targets || (transaction.target ? [transaction.target] : [])
  return operations.map((operation, index) => ({
    operation,
    target:
      targets[index] ||
      transaction.target || {
        documentType: '',
        documentName: '',
        ref: operation.ref
      },
    before:
      (index === 0 ? transaction.before : targets[index]?.before) || {},
    expectedAfter:
      (index === 0 ? transaction.expectedAfter : targets[index]?.expectedAfter) || {},
    reopenedAfter:
      transaction.reopenedChanges?.[index]?.reopenedAfter ||
      (index === 0 ? transaction.reopenedAfter : undefined)
  }))
}

function statusTitle(transaction: MutationTransaction, count: number): string {
  if (transaction.state === 'verified') return '工程变更已在副本中验证'
  if (transaction.state === 'failed') return '工程变更失败，原工程未被修改'
  if (transaction.state === 'interrupted') return '上次工程变更被中断'
  return count > 1 ? `确认 ${count} 项工程变更计划` : '确认工程变更计划'
}

export function MakerMindMutationHost(): React.JSX.Element | null {
  const enabled = isMakerMindDesktop()
  const [transactions, setTransactions] = useState<MutationTransaction[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState<'' | 'apply' | 'restore'>('')
  const [actionError, setActionError] = useState('')

  const refresh = useCallback(async (): Promise<void> => {
    if (!enabled || !window.makerMind) return
    try {
      const result = (await window.makerMind('mutation:get')) as MutationTransaction[]
      if (Array.isArray(result)) setTransactions(result)
    } catch {}
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    void refresh()
    const timer = window.setInterval(() => void refresh(), 800)
    return () => window.clearInterval(timer)
  }, [enabled, refresh])

  const active = useMemo(() => {
    return transactions.find((transaction) => {
      if (dismissed.has(transaction.id)) return false
      return (
        transaction.state === 'proposed' ||
        ((transaction.state === 'verified' ||
          transaction.state === 'failed' ||
          transaction.state === 'interrupted') &&
          !dismissed.has(transaction.id))
      )
    })
  }, [dismissed, transactions])

  if (!enabled || !active) return null

  const changes = transactionChanges(active)
  const changeCount = changes.length || active.changeCount || 1

  const apply = async (): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy('apply')
    setActionError('')
    try {
      const result = (await window.makerMind('mutation:apply', {
        id: active.id
      })) as MutationTransaction
      setTransactions((current) => [
        result,
        ...current.filter((transaction) => transaction.id !== result.id)
      ])
    } catch (cause) {
      setActionError(String(cause).replace(/^.*Error: /, ''))
      await refresh()
    } finally {
      setBusy('')
    }
  }

  const restore = async (): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy('restore')
    setActionError('')
    try {
      if (active.state !== 'proposed' && active.checkpoint?.id) {
        const restored = (await window.makerMind('checkpoint-restore', {
          id: active.checkpoint.id
        })) as { transaction?: MutationTransaction } | MutationTransaction
        const transaction =
          'transaction' in restored && restored.transaction ? restored.transaction : restored
        setTransactions((current) => [
          transaction as MutationTransaction,
          ...current.filter((item) => item.id !== active.id)
        ])
      } else {
        await window.makerMind('mutation:rollback', { id: active.id })
      }
      setDismissed((current) => new Set(current).add(active.id))
      await refresh()
    } catch (cause) {
      setActionError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy('')
    }
  }

  const close = (): void => {
    if (busy) return
    setDismissed((current) => new Set(current).add(active.id))
    setActionError('')
  }

  const verified = active.state === 'verified'
  const failed = active.state === 'failed' || active.state === 'interrupted'
  const unexpected = active.semanticDiff?.unexpected || []

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent size="form" showCloseButton={!busy} busy={Boolean(busy)}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            {verified ? (
              <ShieldCheck className="size-4 text-emerald-500" aria-hidden />
            ) : failed ? (
              <TriangleAlert className="size-4 text-destructive" aria-hidden />
            ) : null}
            <DialogTitle>{statusTitle(active, changeCount)}</DialogTitle>
          </div>
          <DialogDescription size="compact">
            {verified
              ? `${changeCount} 项计划操作已在独立会话中保存、重新打开并逐项核对。原工程保持不变。`
              : failed
                ? '候选副本仅用于诊断。原工程保持不变，可按检查点 ID 恢复基线。'
                : '确认后才会创建独立副本和检查点，并调用嘉立创 EDA 官方接口执行整个 ChangeSet。原工程不会修改。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[58vh] gap-3 overflow-auto text-sm">
          <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md border border-border p-3">
            <dt className="text-muted-foreground">工程</dt>
            <dd className="break-words font-medium">{active.projectName}</dd>
            <dt className="text-muted-foreground">源工程</dt>
            <dd className="break-all text-xs text-muted-foreground">{active.sourcePath}</dd>
            <dt className="text-muted-foreground">变更数量</dt>
            <dd>{changeCount} 项</dd>
            {active.checkpoint ? (
              <>
                <dt className="text-muted-foreground">检查点</dt>
                <dd className="break-all font-mono text-xs">
                  {active.checkpoint.name} · {active.checkpoint.id}
                </dd>
              </>
            ) : null}
            {active.partialApplication ? (
              <>
                <dt className="text-muted-foreground">执行进度</dt>
                <dd className="text-status-warning-text">
                  已完成 {active.partialApplication.completed} / {active.partialApplication.total} 项
                </dd>
              </>
            ) : null}
          </dl>

          <div className="grid gap-2">
            {changes.map((change, index) => {
              const values = beforeAfter(change)
              return (
                <div
                  key={`${change.operation.ref}-${change.operation.kind}-${index}`}
                  className="rounded-md border border-border p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="grid size-5 place-items-center rounded bg-muted text-[10px] font-medium">
                      {index + 1}
                    </span>
                    <span className="font-medium">
                      {operationTitle(change.operation)} · {change.target.ref}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {change.target.documentType} · {change.target.documentName}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-[56px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
                    <span className="text-muted-foreground">修改前</span>
                    <span className="font-mono">{values.before}</span>
                    <span className="text-muted-foreground">修改后</span>
                    <span className="font-mono font-medium">{values.after}</span>
                    {verified ? (
                      <>
                        <span className="text-muted-foreground">回读结果</span>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          {reopenedText(change)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>

          {verified ? (
            <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md border border-border p-3 text-xs">
              <dt className="text-muted-foreground">语义差异</dt>
              <dd>
                计划 {active.semanticDiff?.expected?.length || 0} 项，回读{' '}
                {active.semanticDiff?.actual?.length || 0} 项，计划外{' '}
                {unexpected.length} 项
              </dd>
              <dt className="text-muted-foreground">变化文件</dt>
              <dd className="break-all">
                {active.changedFiles?.join('、') || '未检测到文件变化'}
              </dd>
            </dl>
          ) : null}

          {!verified ? (
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              仅写入 MakerMind 创建的独立工作副本。全部操作保存并重新打开核对通过后才会显示完成。模型无法直接执行或撤销此步骤。
            </p>
          ) : null}
          {unexpected.length ? (
            <DialogError>
              检测到 {unexpected.length} 项计划外变化：{unexpected.map((item) => item.path).join('、')}
            </DialogError>
          ) : null}
          {active.error?.message || actionError ? (
            <DialogError>{actionError || active.error?.message}</DialogError>
          ) : null}
        </div>

        <DialogFooter>
          {active.state === 'proposed' ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(busy)}
                onClick={() => void restore()}
              >
                {busy === 'restore' ? '正在取消…' : '取消'}
              </Button>
              <Button type="button" size="sm" disabled={Boolean(busy)} onClick={() => void apply()}>
                {busy === 'apply'
                  ? `正在执行 ${changeCount} 项并重新读取…`
                  : changeCount > 1
                    ? `在副本中应用 ${changeCount} 项`
                    : '在副本中应用'}
              </Button>
            </>
          ) : verified ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(busy)}
                onClick={() => void restore()}
              >
                {busy === 'restore' ? '正在核对并恢复…' : '恢复检查点'}
              </Button>
              <Button type="button" size="sm" disabled={Boolean(busy)} onClick={close}>
                保留候选并关闭
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(busy)}
                onClick={close}
              >
                关闭
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={Boolean(busy)}
                onClick={() => void restore()}
              >
                {busy === 'restore' ? '正在核对并恢复…' : '恢复检查点到基线'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

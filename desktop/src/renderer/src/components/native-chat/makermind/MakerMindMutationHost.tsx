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
  operation: ChangeOperation
  target: {
    documentType: string
    documentName: string
    ref: string
  }
  before: Record<string, unknown>
  expectedAfter: Record<string, unknown>
  reopenedAfter?: Record<string, unknown>
  changedFiles?: string[]
  semanticDiff?: {
    expected?: Array<{ path: string; before: unknown; after: unknown }>
    unexpected?: Array<{ path: string; before: unknown; after: unknown }>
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

function beforeAfter(transaction: MutationTransaction): { before: string; after: string } {
  const operation = transaction.operation
  if (operation.kind === 'schematic.setComponentName') {
    return { before: operation.expected, after: operation.value }
  }
  const before = transaction.before
  const after = transaction.expectedAfter
  return {
    before: `X ${valueText(before.x)} · Y ${valueText(before.y)}`,
    after: `X ${valueText(after.x)} · Y ${valueText(after.y)}`
  }
}

function statusTitle(transaction: MutationTransaction): string {
  if (transaction.state === 'verified') return '工程变更已在副本中验证'
  if (transaction.state === 'failed') return '工程变更失败，原工程未被修改'
  if (transaction.state === 'interrupted') return '上次工程变更被中断'
  return '确认工程变更计划'
}

export function MakerMindMutationHost(): React.JSX.Element | null {
  const enabled = isMakerMindDesktop()
  const [transactions, setTransactions] = useState<MutationTransaction[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState<'' | 'apply' | 'rollback'>('')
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

  const rollback = async (): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy('rollback')
    setActionError('')
    try {
      const result = (await window.makerMind('mutation:rollback', {
        id: active.id
      })) as MutationTransaction
      setDismissed((current) => new Set(current).add(result.id))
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

  const values = beforeAfter(active)
  const verified = active.state === 'verified'
  const failed = active.state === 'failed' || active.state === 'interrupted'
  const reopened = active.reopenedAfter ?? {}
  const reopenedText =
    active.operation.kind === 'schematic.setComponentName'
      ? `重开后读取：${valueText(reopened.name)}`
      : `重开后读取：X ${valueText(reopened.x)} · Y ${valueText(reopened.y)}`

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
            <DialogTitle>{statusTitle(active)}</DialogTitle>
          </div>
          <DialogDescription size="compact">
            {verified
              ? '独立会话已重新打开副本并核对计划变化。原工程保持不变。'
              : failed
                ? '候选副本仅用于诊断。原工程保持不变，可放弃候选并恢复基线。'
                : '确认后才会复制工程并调用嘉立创 EDA 官方接口写入副本。原工程不会修改。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 text-sm">
          <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md border border-border p-3">
            <dt className="text-muted-foreground">工程</dt>
            <dd className="break-words font-medium">{active.projectName}</dd>
            <dt className="text-muted-foreground">源工程</dt>
            <dd className="break-all text-xs text-muted-foreground">{active.sourcePath}</dd>
            <dt className="text-muted-foreground">操作</dt>
            <dd>
              {operationTitle(active.operation)} · {active.target.ref}
            </dd>
            <dt className="text-muted-foreground">目标文档</dt>
            <dd>
              {active.target.documentType} · {active.target.documentName}
            </dd>
            <dt className="text-muted-foreground">修改前</dt>
            <dd className="font-mono">{values.before}</dd>
            <dt className="text-muted-foreground">修改后</dt>
            <dd className="font-mono font-medium">{values.after}</dd>
            {verified ? (
              <>
                <dt className="text-muted-foreground">回读结果</dt>
                <dd className="font-mono text-emerald-600 dark:text-emerald-400">{reopenedText}</dd>
                <dt className="text-muted-foreground">变化文件</dt>
                <dd className="break-all text-xs">
                  {active.changedFiles?.join('、') || '未检测到文件变化'}
                </dd>
              </>
            ) : null}
          </dl>

          {!verified ? (
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              仅写入 MakerMind
              创建的独立工作副本。保存、关闭并重新打开验证通过后才会显示完成。模型无法直接执行此步骤。
            </p>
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
                onClick={() => void rollback()}
              >
                {busy === 'rollback' ? '正在取消…' : '取消'}
              </Button>
              <Button type="button" size="sm" disabled={Boolean(busy)} onClick={() => void apply()}>
                {busy === 'apply' ? '正在修改并重新读取…' : '在副本中应用'}
              </Button>
            </>
          ) : verified ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(busy)}
                onClick={() => void rollback()}
              >
                {busy === 'rollback' ? '正在恢复基线…' : '回滚副本'}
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
                onClick={() => void rollback()}
              >
                {busy === 'rollback' ? '正在恢复基线…' : '放弃候选并恢复基线'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

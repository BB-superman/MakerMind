import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { navigate } from './mm-navigation'

type Step = {
  taskId: string
  title: string
  status: string
  message?: string
  reason?: string
  dependencies: string[]
  optional: boolean
  verificationEvidence: { path: string; summary: string; version: number }[]
}
type Plan = {
  planId: string
  name: string
  requirementsVersion: number
  tasks: Step[]
  status: string
  acceptance: string
  message?: string
  impact: string[]
}

export function DevelopmentPlan({ scope, disabled }: { scope?: string; disabled?: boolean }) {
  const [plan, setPlan] = useState<Plan>()
  const [error, setError] = useState('')
  const [value, setValue] = useState('')
  useEffect(() => {
    let alive = true
    let seq = 0
    const load = () => {
      const id = ++seq
      void window.makerMind?.('plan-get', { scope }).then(p => {
        if (alive && seq === id) setPlan(p)
      }).catch(() => { if (alive && seq === id) setPlan(undefined) })
    }
    load()
    const off = window.makerMindOn?.('mm:rail-status-changed', load)
    return () => { alive = false; off?.() }
  }, [scope])
  if (!plan) return null
  const running = plan.status === '执行中'
  const command = (action: string, taskId?: string) => {
    setError('')
    void window.makerMind?.('plan-command', { scope, planId: plan.planId, action, taskId, value })
      .then(setPlan).catch(e => setError(String(e)))
  }
  const count = plan.tasks.filter(t => t.status === '已完成').length
  return <article className="w-full min-w-0 space-y-2 rounded border p-2 text-xs break-words">
    <strong>开发计划 · {plan.name} · V{plan.requirementsVersion}</strong>
    <p>{plan.status} · {count}/{plan.tasks.length} 已完成 · {plan.tasks.find(t => t.status === '执行中')?.title || plan.message}</p>
    {scope ? <Button size="sm" variant="outline" onClick={() => navigate('mmTasks')}>编辑计划与查看证据</Button> : <>
      {plan.impact.map((line, i) => <p key={i}>{line}</p>)}
      {plan.tasks.map((t,i) => <section key={t.taskId} className="space-y-1 border-t pt-2">
        <p>{i+1}. {t.title} · {t.status}</p>
        <p className="text-muted-foreground">{t.message || t.reason}</p>
        {t.verificationEvidence.map(e => <details key={e.path}><summary>V{e.version} 执行证据</summary>
          <p>{e.summary}</p><code className="select-text break-all">{e.path}</code></details>)}
        {!running && i > 0 && !t.dependencies.includes(plan.tasks[i-1].taskId) &&
          <Button variant="ghost" size="sm" onClick={() => command('up',t.taskId)}>上移</Button>}
        {!running && t.optional && <Button variant="ghost" size="sm" onClick={() => command('omit',t.taskId)}>移除可选项</Button>}
      </section>)}
      <p>人工验收要求 · {plan.acceptance || '尚未添加'}</p>
      <Input aria-label="验收要求" value={value} onChange={e => setValue(e.target.value)} />
      <Button disabled={running || !value.trim()} size="sm" variant="outline" onClick={() => command('acceptance')}>保存验收要求</Button>
      <Button size="sm" variant="ghost" onClick={() => navigate('mmRequirements')}>修改需求</Button>
    </>}
    {!disabled && <div className="flex flex-wrap gap-1">
      {running ? <Button size="sm" onClick={() => command('pause')}>暂停</Button> :
        <Button size="sm" onClick={() => command('start')}>{plan.status === '等待确认' ? '确认并开始' : plan.status === '已暂停' ? '继续开发' : '重试计划'}</Button>}
      {plan.status !== '已取消' && <Button variant="outline" size="sm" onClick={() => command('cancel')}>取消计划</Button>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </article>
}

export function DraftPlan({ scope, text }: { scope: string; text: string }) {
  const [plan, setPlan] = useState<Plan>()
  useEffect(() => {
    let live = true
    if (text) void window.makerMind?.('plan-preview', { scope })
      .then(p => { if (live) setPlan(p) })
      .catch(() => { if (live) setPlan(undefined) })
    return () => { live = false }
  }, [scope, text])
  if (!text || !plan) return null
  return <details className="max-h-44 overflow-y-auto text-xs">
    <summary>开发计划预览 · {plan.tasks.length} 步 · 尚未执行</summary>
    {plan.impact.map((line, i) => <p key={i}>{line}</p>)}
    {plan.tasks.map(t => <p key={t.taskId}>{t.title} · {t.reason || '待确认'}</p>)}
  </details>
}

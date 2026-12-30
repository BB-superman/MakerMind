import { BoardWorkspace, type BoardAudit, type BoardHistory } from './BoardWorkspace'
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
type Evidence = { planId?: string; checks: [string, string][]; report: boolean }
type Climate = {
  editable?: boolean
  history?: BoardHistory
  option?: { address: number; side: string; unitKey: boolean; displayAddress: number }
  run?: {
    id: string; canCancel?: boolean; canResume?: boolean; stage: string; finished: boolean; summary?: string; candidatePath?: string
    option?: { passives?: { ref: string; code: string; mpn: string; packageName: string }[] }
  }
}
type Plan = {
  climate?: Climate
  history?: {
    evidence?: Evidence
    current: number
    currentId: string
    pending?: { evidence?: Evidence; id: string; version: number; diff: string[]; conflicts: string[] }
  }
  carrier?: { ports: { module: string }[]; key?: { gpio: number } }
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
  const [reviews, setReviews] = useState<Record<string, BoardAudit>>({})
  const [building, setBuilding] = useState(false)
  const [result, setResult] = useState('')
  useEffect(() => {
    setResult('')
    let live = true
    if (text) void window.makerMind?.('plan-preview', { scope })
      .then(p => { if (live) setPlan(p) })
      .catch(() => { if (live) setPlan(undefined) })
    return () => { live = false }
  }, [scope, text])
  const planId = plan?.planId
  const tracking = building || plan?.climate?.run?.finished === false
  useEffect(() => {
    if (!tracking || !planId || !plan?.climate) return
    let live = true
    const timer = setInterval(() => {
      void window.makerMind?.('c3-status', { scope, planId }).then((climate: Climate) => {
        if (live) setPlan(p => p && p.planId === planId ? { ...p, climate } : p)
      }).catch(() => clearInterval(timer))
    }, 2500)
    return () => { live = false; clearInterval(timer) }
  }, [scope, planId, tracking, !!plan?.climate])
  if (!text || !plan) return null
  const { option, run, history: boards, editable } = plan.climate ?? {}
  const candidate = boards?.versions.find(v => v.status === 'candidate')
  const changeBoard = async (id: string, action: string) => {
    try {
      setResult('')
      const response = await window.makerMind?.('c3-version', { scope, planId, id, action })
      if (action === 'inspect-step' || action === 'slice') {
        setResult(response.message)
        return
      }
      if (action === 'audit') {
        setReviews(prev => ({ ...prev, [id]: response }))
        return
      }
      const climate: Climate = action === 'repair' ? response.climate : response
      if (action === 'repair') {
        const report = climate.history?.versions.find(v => v.id === id)?.audit
        if (report) setReviews(prev => ({ ...prev, [id]: report }))
        setResult(response.repair.applied ? '已从同版本编译缓存恢复固件，已复核' :
          response.repair.reason || response.repair.attempts?.at(-1)?.error || '未修复，已达到尝试上限')
      }
      setPlan(p => p && p.planId === planId ? { ...p, climate } : p)
    } catch (e) {
      setResult(String(e))
    }
  }
  const controlClimate = async (action: 'task-cancel' | 'task-resume') => {
    if (!run) return
    setResult('')
    try {
      await window.makerMind?.(action, { id: run.id })
      const climate = await window.makerMind?.('c3-status', { scope, planId })
      setPlan(p => p && p.planId === planId ? { ...p, climate } : p)
    } catch (e) {
      setResult(String(e))
    }
  }
  const history = plan.history
  const pending = history?.pending
  const decide = async (action: string, id: string) => {
    try {
      const updated = await window.makerMind?.('carrier-version', { scope, action, id })
      setPlan({ ...plan, history: updated })
      if (action !== 'show' && action !== 'report') setResult(action === 'accept' ? '已切换本地工程版本' : '保留原版，候选文件已归档')
    } catch (e) {
      setResult(String(e))
    }
  }
  const evidence = pending?.evidence ?? history?.evidence
  const built = !!run?.candidatePath || (!!evidence && evidence.planId === plan.planId)
  return <section className="min-w-0 space-y-2 text-xs">
    {run && (!run.finished || run.canResume || !boards) && <div role="status" className="space-y-1 break-words rounded-lg border p-2">
      <strong>组合板 · {run.stage}</strong>
      {run.summary && <p>{run.summary}</p>}
      {run.canCancel && <Button size="sm" variant="outline" onClick={() => void controlClimate('task-cancel')}>取消组合板任务</Button>}
      {run.canResume && option && <Button size="sm" onClick={() => void controlClimate('task-resume')}>从已保存阶段继续</Button>}
      {run.candidatePath && <Button size="sm" variant="outline" onClick={() =>
        void window.makerMind?.('c3-show', { scope, planId }).catch(e => setResult(String(e)))}>查看工程副本</Button>}
    </div>}
    {boards && <BoardWorkspace key={scope + planId} boards={boards} reviews={reviews} editable={editable} tracking={tracking} change={changeBoard} result={result} />}
    {!!run?.option?.passives?.length && <details className="break-words">
      <summary className="cursor-pointer">本次任务已选阻容 · {run.option.passives.length} 个</summary>
      {run.option.passives.map(p => <p key={p.ref}>{p.ref} · {p.code} · {p.mpn} · {p.packageName}</p>)}
    </details>}
    {result && <p role="status" className="break-all">{result}</p>}
    <details className="space-y-2">
    <summary className="cursor-pointer text-muted-foreground">{boards ? '开发计划与生成选项' : '查看开发计划'} · {plan.tasks.length} 步</summary>
    {history && <div className="space-y-1">
      <Button size="sm" variant="outline" onClick={() => void decide('show', history.currentId)}>查看当前转接板 V{history.current}</Button>
      {history.evidence?.report && <Button size="sm" variant="outline" onClick={() => void decide('report', history.currentId)}>当前成果页</Button>}
      {evidence && <details><summary>{pending ? '候选' : '当前版本'}生成时的检查记录</summary>
        {evidence.checks.map(([title, value]) => <p key={title}>{title} · {value}</p>)}
      </details>}
      {pending?.evidence?.report && <Button size="sm" variant="outline" onClick={() => void decide('report', pending.id)}>候选成果页</Button>}
      {pending && <>
        <p>候选 V{pending.version} · {pending.diff.join('、') || '设计参数相同'}</p>
        {pending.conflicts.map(line => <p key={line} role="alert">{line}</p>)}
        <Button size="sm" variant="outline" onClick={() => void decide('show', pending.id)}>查看候选</Button>
        <Button size="sm" disabled={!!pending.conflicts.length || !plan.carrier} onClick={() => void decide('accept', pending.id)}>接受</Button>
        <Button size="sm" variant="outline" disabled={!plan.carrier} onClick={() => void decide('discard', pending.id)}>放弃</Button>
      </>}
    </div>}
    {option && !pending && !candidate && <div className="space-y-1 py-1">
      <p>本地双层组合板 · ESP32-C3-MINI-1、板载 SHT30（0x{option.address.toString(16)}）、外接 OLED（方案地址 0x{option.displayAddress.toString(16)}）、USB-C 供电、启动和复位键{option.unitKey ? (option.side === 'left' ? '、左侧温标键' : '、右侧温标键') : '，无温标键'}。独立副本，未铺铜。</p>
      <p>确认后从嘉立创全在线库自动匹配阻容料号。改版沿用已选料号，跳过锁定器件。缺料时暂停，可继续匹配。</p>
      <Button size="sm" disabled={tracking} onClick={async () => {
        setBuilding(true)
        setResult('')
        try {
          const next = await window.makerMind?.('c3-build', { scope, planId })
          setPlan(p => p?.planId === planId && p?.climate ? { ...p, climate: { ...p.climate, run: next } } : p)
        } catch (e) {
          setResult(String(e))
        } finally {
          setBuilding(false)
        }
      }}>{boards ? '生成改版候选' : run ? '重新生成组合板副本' : '确认生成组合板、固件与外壳'}</Button>
    </div>}
    {plan.carrier && !pending && <div className="space-y-1 py-1">
      <p>转接板建议 · {plan.carrier.ports.map(p => p.module).join(' + ')}{plan.carrier.key && ' + 消抖按键'}</p>
      <Button size="sm" variant="outline" disabled={tracking} onClick={async () => {
        setBuilding(true)
        try {
          const draft = await window.makerMind?.('carrier-build', { scope, planId: plan.planId })
          setPlan({ ...plan, history: draft.history })
          setResult(draft.notes.join(' ') + ' ' + draft.candidatePath)
        } catch (e) {
          setResult(String(e))
        } finally {
          setBuilding(false)
        }
      }}>{building ? '正在构建…' : '按已保存的 V' + plan.requirementsVersion + ' 生成转接板、外壳和固件'}</Button>
    </div>}
    {plan.impact.map((line, i) => <p key={i}>{line}</p>)}
    {!built && plan.tasks.map(t => <p key={t.taskId}>{t.title} · {t.reason || '待确认'}</p>)}
    </details>
  </section>
}

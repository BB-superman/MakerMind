import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { navigate } from './mm-navigation'

type Item = {
  id: string
  text: string
  category: string
  confirmed: boolean
  source: string
  method: string
  verification: string
  lock?: { target: string; kind: string }
  evidence: { id: string; result: string; evidence: string; version: number }[]
}
type Snapshot = {
  projectId: string
  version: number
  name: string
  items: Item[]
  checks: {
    id: string
    version: number
    projectVersion: string
    result: string
    stale: boolean
    evidence: string
  }[]
  projectVersion: string
  createdAt: number
}
export type RequirementDraft = {
  id: string
  baseVersion: number
  restoreVersion?: number
  changed: string[]
  domains: string[]
  before: Snapshot
  after: Snapshot
}
const labels: Record<string, string> = {
  user: '用户要求',
  engineering: '工程事实',
  missing: '待确认',
  recommendation: 'AI 推荐',
  selection: '器件选型',
  schematic: '原理图',
  pcb: 'PCB',
  enclosure: '外壳',
  firmware: '固件',
  verification: '验证',
  delivery: '交付',
  stale: '待复核',
  passed: '通过',
  failed: '未通过',
  unverified: '未验证'
}
const categories: Record<string, string> = {
  function: '功能',
  purpose: '用途',
  type: '产品类型',
  dimensions: '尺寸',
  power: '供电',
  interface: '接口',
  budget: '预算',
  component: '器件',
  decision: '设计决策',
  acceptance: '验收条件',
  lock: '锁定约束'
}
const locks: Record<string, string> = {
  model: '型号',
  footprint: '封装',
  position: '位置',
  rotation: '朝向',
  interface: '接口位置',
  pin: '引脚分配',
  board: '板框尺寸',
  preserve: '禁止删除或替换'
}
const show = (i?: Item) =>
  i
    ? [i.text, i.confirmed ? '已确认' : labels[i.source], i.method].filter(Boolean).join(' · ')
    : '无'
async function api(op: string, args: Record<string, unknown> = {}) {
  if (!window.makerMind) throw Error('工程服务未连接')
  return window.makerMind(op, args)
}
export function RequirementPreview({
  draft,
  cancel,
  done,
  disabled = false
}: {
  draft: RequirementDraft
  cancel: () => void
  done?: () => void
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function apply() {
    setBusy(true)
    try {
      await api(draft.restoreVersion ? 'requirements_restore' : 'requirements_apply', {
        id: draft.id,
        confirmed: true
      })
      done?.()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="space-y-2 rounded border bg-background p-2 text-xs">
      <strong>
        {draft.restoreVersion ? '恢复到需求 V' + draft.restoreVersion : '需求变更预览'} · 基于 V
        {draft.baseVersion}
      </strong>
      {draft.before.name !== draft.after.name && (
        <p>
          {draft.before.name || '未命名'} → {draft.after.name}
        </p>
      )}
      {draft.changed.map((id) => (
        <div key={id} className="break-words">
          <div className="text-muted-foreground">
            原有　{show(draft.before.items.find((x) => x.id === id))}
          </div>
          <div>变更　{show(draft.after.items.find((x) => x.id === id))}</div>
        </div>
      ))}
      <p>需要复核　{draft.domains.map((x) => labels[x]).join('、') || '无'}</p>
      <p className="text-muted-foreground">只更新需求记录，工程文件保持不变。</p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        <Button size="sm" disabled={disabled || busy} onClick={() => void apply()}>
          {draft.restoreVersion ? '确认恢复' : '确认需求变更'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>
          取消
        </Button>
      </div>
    </article>
  )
}
export function RequirementsPanel({ revision }: { revision: number }) {
  const [record, setRecord] = useState<Snapshot>()
  const [draft, setDraft] = useState<RequirementDraft>()
  const [history, setHistory] = useState<Snapshot[]>()
  const [editing, setEditing] = useState<Item>()
  const [text, setText] = useState('')
  const [method, setMethod] = useState('')
  const [category, setCategory] = useState('function')
  const [kind, setKind] = useState('position')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [tick, reload] = useState(0)
  useEffect(() => {
    let live = true
    const load = () => reload((n) => n + 1)
    const off = window.makerMindOn?.('mm:rail-status-changed', load)
    void api('requirements_get')
      .then((r) => {
        if (live) setRecord(r)
      })
      .catch((e) => {
        if (live) setError(String(e))
      })
    return () => {
      live = false
      off?.()
    }
  }, [revision, tick])
  function reset() {
    setEditing(undefined)
    setText('')
    setMethod('')
    setDraft(undefined)
    setTarget('')
    setCategory('function')
    setHistory(undefined)
    setError('')
  }
  async function preview(operation?: Record<string, unknown>, restoreVersion?: number) {
    if (!record) return
    setError('')
    try {
      setDraft(
        await api('requirements_propose', {
          projectId: record.projectId,
          baseVersion: record.version,
          operations: operation ? [operation] : [],
          restoreVersion
        })
      )
    } catch (e) {
      setError(String(e))
    }
  }
  const box = 'w-full rounded border bg-background p-2'
  return (
    <div className="space-y-3 text-xs">
      {error && (
        <p role="alert" className="break-words text-destructive">
          {error}
        </p>
      )}
      {record && (
        <>
          <div className="flex items-center justify-between gap-2">
            <strong>
              {record.name || '产品需求'} · V{record.version}
            </strong>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (history) setHistory(undefined)
                else
                  void api('requirements_history')
                    .then(setHistory)
                    .catch((e) => setError(String(e)))
              }}
            >
              版本历史
            </Button>
          </div>
          {history && (
            <div className="space-y-2">
              {[...history].reverse().map((h) => (
                <details key={h.version}>
                  <summary className="cursor-pointer">
                    V{h.version} · {new Date(h.createdAt).toLocaleString()}
                  </summary>
                  <p>{h.name}</p>
                  {h.items.map((i) => (
                    <p key={i.id}>{show(i)}</p>
                  ))}
                  {h.version !== record.version && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void preview(undefined, h.version)}
                    >
                      对比并恢复
                    </Button>
                  )}
                </details>
              ))}
            </div>
          )}
          {draft && (
            <RequirementPreview
              key={draft.id}
              draft={draft}
              cancel={() => setDraft(undefined)}
              done={() => {
                reset()
                reload((n) => n + 1)
              }}
            />
          )}
          {!draft && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault()
                void preview({
                  action: category === 'name' ? 'rename' : editing ? 'edit' : 'add',
                  category,
                  text,
                  method,
                  id: editing?.id,
                  lock: category === 'lock' ? { kind, target } : undefined
                })
              }}
            >
              <select
                disabled={!!editing}
                aria-label="需求类别"
                value={category}
                className={box}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="name">产品名称</option>
                {Object.entries(categories).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              {category === 'lock' && (
                <>
                  <select
                    className={box}
                    aria-label="锁定类型"
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {Object.entries(locks).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <Input
                    aria-label="锁定对象"
                    placeholder="器件位号或板框标识"
                    required
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </>
              )}
              <textarea
                className={box}
                aria-label="需求内容"
                placeholder="写下需求或设计限制"
                required
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {category !== 'name' && (
                <Input
                  aria-label="验证方法"
                  placeholder="验证方法（可选）"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                />
              )}
              <Button size="sm" type="submit">
                预览{editing ? '修改' : '新增'}
              </Button>
              {editing && (
                <Button type="button" size="sm" variant="ghost" onClick={reset}>
                  取消编辑
                </Button>
              )}
            </form>
          )}
          {record.checks?.length > 0 && (
            <details>
              <summary className="cursor-pointer">
                检查记录 · {record.checks.filter((x) => x.stale).length} 项待复核
              </summary>
              {[...record.checks].reverse().map((c) => (
                <p key={c.id} className="break-all border-b py-2">
                  需求 V{c.version} · 工程 {c.projectVersion.slice(0, 8)} ·{' '}
                  {c.stale ? '待复核' : labels[c.result]}
                  <br />
                  {c.evidence}
                </p>
              ))}
            </details>
          )}
          {!record.items.length && <p>尚无需求记录。确认第一项后保存。</p>}
          {record.items.map((i) => (
            <article key={i.id} className="space-y-1 rounded border p-2">
              <div className="text-muted-foreground">
                {categories[i.category]} · {labels[i.source]}
                {i.confirmed ? ' · 已确认' : ''} · {labels[i.verification]}
              </div>
              <div className="break-words font-medium">{i.text}</div>
              {i.lock && (
                <p>
                  {i.lock.target} · {locks[i.lock.kind]}
                </p>
              )}
              {i.method && <p>验证方法　{i.method}</p>}
              {i.evidence.map((e) => (
                <p key={e.id} className="break-all">
                  V{e.version} · {labels[e.result]} · {e.evidence}
                </p>
              ))}
              {!draft && (
                <div className="flex flex-wrap gap-1">
                  {i.source === 'recommendation' && !i.confirmed && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void preview({ action: 'accept', id: i.id })}
                    >
                      接受推荐
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(i)
                      setText(i.text)
                      setCategory(i.category)
                      setMethod(i.method)
                      setKind(i.lock?.kind || 'position')
                      setTarget(i.lock?.target || '')
                    }}
                  >
                    编辑
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void preview({ action: 'remove', id: i.id })}
                  >
                    {i.lock ? '解除锁定' : '移除'}
                  </Button>
                </div>
              )}
            </article>
          ))}
          <Button size="sm" variant="outline" onClick={() => void window.makerMind?.('plan-create').then(() => navigate('mmTasks')).catch(e => setError(String(e)))}>
            制定开发计划
          </Button>
        </>
      )}
    </div>
  )
}

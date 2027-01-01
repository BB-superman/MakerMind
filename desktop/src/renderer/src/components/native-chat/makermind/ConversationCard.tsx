import { FlowCard, type Product } from './ProductFlow'
import { ExecutionRecords } from './DesignActivity'
import { MakerMindLogo } from '@/components/brand/MakerMindLogo'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { isThreadHomeRequestOrGroup } from '../../../../../shared/folder-workspaces/thread-home'
import { rememberProjectChat } from '@/lib/makermind-open-project'
import { navigate } from '@/components/app-rail/mm-navigation'
import { RequirementPreview, type RequirementDraft } from '@/components/app-rail/RequirementsPanel'
import { DevelopmentPlan, DraftPlan } from '@/components/app-rail/DevelopmentPlan'

type Conversation = {
  projectFolder?: string
  product?: Product
  definition?: { name: string; version: number; count: number }
  definitionCurrent?: boolean
  onlineParts?: {
    taskId?: string
    name: string
    modelId: string
    stale?: boolean
    approved?: boolean
    pinEvidence?: Array<{ ref: string; pins: string[]; pads: string[] }>
    plan?: { proposal?: { text: string } }
    simulation?: { id?: string; verified: boolean; summary: string }
    items: Array<{
      id: string
      reason?: string
      choice?: string
      priorCode?: string
      candidates?: Array<{ code: string; name: string; packageName: string; description?: string }>
    }>
  }
  requirementDraft?: RequirementDraft
  requirementVersion?: number
  projectActive?: boolean
  scope: string
  stage: string
  kind: 'none' | 'draft' | 'existing' | 'candidate'
  mode: 'auto' | 'discussion'
  text: string
  versionId?: string
  taskId?: string
  running: boolean
  message?: string
  project?: string
  modelId?: string
  uuid?: string
  onlineWrite?: { uuid?: string }
  workspacePath?: string
  path?: string
  control?: string
  change?: { id: string; changeCount: number; state: string }
}
type Model = { id: string; name: string; model: string; enabled: boolean }
const labels = {
  none: '讨论新产品',
  draft: '空白草稿',
  existing: '工程对话',
  candidate: '候选版本'
}
export function ConversationCard({
  scope,
  tabId,
  worktreeId,
  productOnly = false
}: {
  productOnly?: boolean
  scope: string
  tabId: string
  worktreeId?: string | null
}) {
  const home = useAppStoreKey('folderWorkspaces', (items) =>
    items.some(
      (item) =>
        folderWorkspaceKey(item.id) === worktreeId &&
        isThreadHomeRequestOrGroup(item.projectGroupId)
    )
  )
  const [state, setState] = useState<Conversation>()
  const [text, setText] = useState<string>()
  const [draftName, setName] = useState<string>()
  const name = draftName ?? state?.onlineParts?.name ?? state?.definition?.name ?? '新产品'
  const [error, setError] = useState('')
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const api = window.makerMind
    if (!api) return
    let live = true
    let latest = 0
    const load = async () => {
      const version = ++latest
      try {
        const current: Conversation = await api('chat-session', {
          scope,
          action: home ? 'home' : 'get'
        })
        if (!live || version !== latest) return
        setText((draft) => draft === current.text ? undefined : draft)
        setState(current)
        const status = await api('status')
        if (live && version === latest) setModels(status.models.filter((m: Model) => m.enabled))
      } catch (e) {
        if (live) setError(String(e))
      }
    }
    void load()
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    const off = window.makerMindOn?.('mm:wish-progress', (event) => {
      if (event.scope !== scope) return
      void load()
      if (event.stage === 'generated' && event.path)
        window.dispatchEvent(new CustomEvent('makermind-project-ready'))
    })
    return () => {
      window.removeEventListener('focus', onFocus)
      live = false
      off?.()
    }
  }, [scope, home])
  useEffect(() => {
    const path = state?.path || state?.workspacePath
    if (path && tabId) rememberProjectChat(path, tabId, worktreeId, scope)
  }, [state?.path, state?.workspacePath, tabId, worktreeId, scope])
  if (!state) return error ? <p role="alert">{error}</p> : null
  const compact =
    state.kind === 'none' &&
    state.stage === 'idle' &&
    !state.running &&
    !state.control &&
    !error &&
    !state.message &&
    !state.text
  const selected = models.find((m) => m.id === (model || state.modelId))?.id || models[0]?.id
  const proposal =
    ['proposal', 'cancelled', 'failed', 'interrupted'].includes(state.stage) && !state.running
  const parts = state.onlineParts
  const action = async (action: string, ref?: string, code?: string) => {
    setError('')
    const submitting = action === 'approve-parts' || action === 'confirm' || action === 'preview-online' || action === 'generate-online' || action === 'recover-online'
    if (submitting) setPending(true)
    try {
      const next = await window.makerMind?.('chat-session', {
        scope,
        action,
        ref,
        code,
        mode: state.mode === 'auto' ? 'discussion' : 'auto',
        text: text ?? state.text,
        modelId: selected,
        taskId: state.taskId,
        name
      })
      setState(next)
      if(action==='define' && next.definitionCurrent)window.dispatchEvent(new CustomEvent('mm:success',{detail:'defined'}))
      if (action === 'dismiss' || submitting) setText(undefined)
    } catch (e) {
      setError(String(e))
    } finally {
      if (submitting) setPending(false)
    }
  }
  const open = async () => {
    try {
      const result = state.path
        ? await window.makerMind?.('open-project', { path: state.path })
        : await window.makerMind?.('open-eda-project', { uuid: state.uuid || state.onlineWrite?.uuid })
      if (result?.workspacePath && tabId && state.kind === 'existing')
        rememberProjectChat(result.workspacePath, tabId, worktreeId, scope)
      window.dispatchEvent(new CustomEvent('makermind-project-ready', { detail: result }))
      setState(await window.makerMind?.('chat-session', { scope, action: 'get' }))
      setError('')
    } catch (e) {
      setError(String(e))
    }
  }
  if (state.product && state.scope===scope) return <FlowCard flow={state.product} scope={scope} uuid={state.uuid} path={state.path} />
  if (productOnly) return null
  if (state.projectFolder && state.stage === 'idle' && !state.running) return null
  if (compact)
    return (
      <div className="mx-3 flex justify-end">
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => void action('mode')}
          aria-pressed={state.mode === 'discussion'}
          title="切换需求识别模式"
        >
          {state.mode === 'auto' ? '自动' : '只讨论'}
        </Button>
      </div>
    )
  return (
    <section
      className="mx-2 max-h-64 space-y-2 overflow-auto rounded-lg border bg-background p-2 text-xs"
      aria-label="工程对话"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate">
          {state.project || labels[state.kind]}
          {state.kind === 'candidate' && ' · 候选版本'}
          {state.versionId && ' · ' + state.versionId.slice(0, 8)}
        </span>
        {state.kind === 'existing' && (
          <Button size="sm" variant="outline" disabled={state.projectActive === false} onClick={() => navigate('mmTasks')}>
            需求{state.requirementVersion ? ' V' + state.requirementVersion : ''}
          </Button>
        )}
        {state.kind === 'none' && state.onlineWrite?.uuid && proposal && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending || state.mode === 'discussion'}
            onClick={() => void action('recover-online')}
          >
            只读核验并恢复
          </Button>
        )}
        {(state.path || state.uuid || state.onlineWrite?.uuid) && !state.running && (
          <Button size="sm" variant="ghost" onClick={open}>
            打开工程
          </Button>
        )}
        <Button
          size="sm"
          disabled={state.running || pending}
          variant="outline"
          onClick={() => void action('mode')}
          aria-pressed={state.mode === 'discussion'}
        >
          {state.mode === 'auto' ? '自动' : '只讨论'}
        </Button>
      </div>
      {state.mode === 'auto' &&
        !proposal &&
        !state.running &&
        ['none', 'draft'].includes(state.kind) && (
          <Button size="sm" variant="outline" onClick={() => void action('edit')}>
            编辑需求
          </Button>
        )}
      {state.kind === 'existing' && state.projectActive === false && (
        <p>请先打开此对话绑定的工程，再查看需求与计划。</p>
      )}
      {state.kind === 'existing' && state.projectActive !== false && <DevelopmentPlan scope={scope} disabled={state.mode === 'discussion'} />}
      {state.requirementDraft && (
        <RequirementPreview
          key={state.requirementDraft.id}
          draft={state.requirementDraft}
          disabled={state.mode === 'discussion'}
          cancel={() => void window.makerMind?.('requirements_dismiss', {
            scope, id: state.requirementDraft?.id
          })}
        />
      )}
      {state.control && (
        <Button size="sm" variant="outline" onClick={() => navigate('mmTasks')}>
          查看工程任务 · 取消或继续
        </Button>
      )}
      {proposal && (
        <article className="space-y-2">
          <strong>确认产品需求</strong>
          {parts?.plan?.proposal && !parts.stale && (
            <p className="text-xs">{parts.approved ? '已采用建议' : 'AI 推荐（待确认）'} · {parts.plan.proposal.text}</p>
          )}
          {parts?.simulation && !parts.stale && (
            <p className="text-xs" title={parts.simulation.id}>
              ngspice 理想电路仿真 · {parts.simulation.verified ? '与手算一致' : '未通过'} · {parts.simulation.summary}
            </p>
          )}
          <DraftPlan key={String(state.definition?.version) + (parts?.approved && !parts.stale ? 'approved' : 'draft')} scope={scope} text={state.text} />
          {state.kind === 'none' && (
            <Input value={name} aria-label="工程名称" onChange={(e) => setName(e.target.value)} />
          )}
          {state.kind === 'none' && !state.onlineWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={pending || state.mode !== 'auto' || !(text ?? state.text)?.trim()}
                onClick={() => void action('define')}>确认立项并保存计划</Button>
              {state.definition && (
                <span className="text-xs">产品定义 V{state.definition.version} · {state.definition.count} 步 · {
                  state.definitionCurrent && state.definition.name === name.trim() && (text ?? state.text) === state.text
                    ? '已保存' : '有变更待确认'
                }</span>
              )}
            </div>
          )}
          <textarea
            className="block w-full rounded border bg-background p-2"
            aria-label="产品需求"
            rows={3}
            maxLength={4000}
            value={text ?? state.text}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => {
              if (e.target.value !== state.text)
                void window
                  .makerMind?.('chat-session', { scope, action: 'save', text: e.target.value })
                  .catch((e) => setError(String(e)))
            }}
          />
          <select
            className="w-full rounded border bg-background p-1"
            aria-label="生成模型"
            value={selected || ''}
            onChange={(e) => setModel(e.target.value)}
          >
            {!models.length && <option value="">请先在设置中启用模型</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.model}
              </option>
            ))}
          </select>
          {parts && parts.modelId === selected && parts.name === name.trim() &&
            (text ?? state.text) === state.text && (
              <fieldset disabled={pending || parts.stale || state.mode === 'discussion'} className="space-y-2">
                <legend>{parts.stale ? '上次选型 · 请重新预检' : parts.approved ? '已确认器件清单' : '在线候选 · 默认推荐首项'}</legend>
                {parts.items.map((row) => (
                  <label key={row.id} className="block text-xs">
                    {row.id} {row.reason}
                    {row.candidates && (
                      <select
                        className="block w-full rounded border bg-background p-1"
                        value={row.choice ?? ''}
                        onChange={(e) => void action('choose-part', row.id, e.target.value)}
                      >
                        {!row.choice && (
                          <option value="" disabled>原选型 {row.priorCode} 未核实，请重新选择</option>
                        )}
                        {row.candidates.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} · {c.name} · {c.packageName} {c.description}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                ))}
                <Button
                  size="sm"
                  disabled={parts.approved || parts.items.some((row) => !row.choice || !!row.reason)}
                  onClick={() => void action('approve-parts')}
                >
                  {pending && !parts.approved ? '正在核对库引脚和焊盘…' : '确认器件清单'}
                </Button>
                {parts.approved && parts.pinEvidence && (
                  <details className="text-xs">
                    <summary>库引脚与焊盘编号一致 · {parts.pinEvidence.length} 个器件</summary>
                    {parts.pinEvidence.map(row => (
                      <p key={row.ref}>{row.ref} · 引脚 {row.pins.join('、')} · 焊盘 {row.pads.join('、')}</p>
                    ))}
                  </details>
                )}
                {parts.approved && !state.onlineWrite && (
                  <Button size="sm" onClick={() => void action('generate-online')}>
                    确认新建云端工程并生成
                  </Button>
                )}
              </fieldset>
            )}
          <div className="flex flex-wrap gap-2">
            {state.kind === 'none' && (
              <Button
                size="sm"
                disabled={pending || state.mode === 'discussion' || !selected || !(text ?? state.text).trim()}
                onClick={() => void action('preview-online')}
              >
                在线预检器件
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={
                pending ||
                state.mode === 'discussion' ||
                !models.some((m) => m.id === selected) ||
                !(text ?? state.text).trim()
              }
              onClick={() => void action('confirm')}
            >
              {state.kind === 'none' ? '生成本地草稿' : '从本地草稿生成'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => void action('dismiss')}
            >
              收起
            </Button>
          </div>
        </article>
      )}
      <ExecutionRecords state={state} />
      {state.message && !state.running && (
        <p role="status" className="break-words text-muted-foreground">
          {state.message}
        </p>
      )}
      {state.running && (
        <article className="flex items-center gap-2">
          <MakerMindLogo variant="layers" delay={200} width={40} />
          <Button
            size="sm"
            variant="outline"
            disabled={state.stage === 'switching'}
            onClick={() => void action('cancel')}
          >
            取消生成
          </Button>
        </article>
      )}
      {state.change && (
        <article>
          涉及 {state.change.changeCount} 项变更{' '}
          <Button size="sm" variant="outline" onClick={() => navigate('mmChanges')}>
            查看差异与检查点
          </Button>
        </article>
      )}
      {state.stage === 'generated' && state.projectActive !== false && (
        <article>
          <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new CustomEvent('mm:inspect', {detail:'review'}))}>
            查看检查
          </Button>{' '}
          可在下方继续修改
        </article>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}

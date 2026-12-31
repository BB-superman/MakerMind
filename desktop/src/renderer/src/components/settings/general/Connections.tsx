import { EnvironmentSettings } from '@/components/onboarding/EnvironmentCheck'
import { useEffect, useState } from 'react'
import { Check, Download, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { Button } from '../../ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { openMakerMindProject } from '@/lib/makermind-open-project'
import { MakerMindProjectPickerDialog } from '@/components/onboarding/landing/MakerMindProjectPickerDialog'

type Config = {
  capability?: string
  id: string
  name: string
  base: string
  model: string
  key: string
  enabled?: boolean
  source?: string
}

type ModelEntry = Omit<Config, 'key'> & { enabled: boolean }

type CcSwitchImportResult = {
  imported: number
  updated: number
  skipped: number
  currentModel?: { id: string; name: string; base: string; model: string } | null
  sources?: string[]
  unsupported?: Array<{ reason: string; count: number }>
  dbName?: string
}

type Status = {
  models: ModelEntry[]
  poolEnabled: boolean
  windows: string[]
  selected: string
  running: boolean
  exe?: string
  error: string
  version?: string
  labels?: Record<string, string>
  project?: string
  path?: string
  fault: string
  discoverySources?: string[]
  candidateCount?: number
  account?: { loggedIn: boolean; displayName: string }
}

declare global {
  interface Window {
    makerMind?: (op: string, args?: unknown) => Promise<any>
  }
}

const blank = { id: '', name: '', base: '', model: '', key: '' }

function useStatus(): {
  status: Status | undefined
  refresh: () => Promise<Status | undefined>
} {
  const [status, setStatus] = useState<Status>()
  const refresh = async (): Promise<Status | undefined> => {
    if (!window.makerMind) {
      return undefined
    }
    try {
      const next = (await window.makerMind('status')) as Status
      setStatus(next)
      return next
    } catch {
      setStatus(undefined)
      return undefined
    }
  }
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    return () => window.clearInterval(timer)
  }, [])
  return { status, refresh }
}

function edaLabel(status: Status): string {
  return (
    status.fault ||
    (status.selected
      ? '已连接'
      : status.windows.length
        ? '请选择窗口'
        : status.running
          ? '等待嘉立创 EDA 窗口'
          : status.exe
            ? '未启动'
            : '未检测到')
  )
}

function hostOf(base: string): string {
  try {
    return new URL(base).host
  } catch {
    return base || '未配置接口地址'
  }
}

function capabilityLabel(capability: string | undefined): string {
  return capability === 'tools'
    ? '支持工具调用'
    : capability === 'chat'
      ? '仅聊天'
      : '能力待检测'
}

function edaDiscoveryLabel(status: Status): string {
  const labels: Record<string, string> = {
    environment: '环境变量',
    remembered: '已记住的位置',
    manual: '手动选择',
    registry: '系统注册信息',
    process: '运行中的客户端',
    path: 'PATH',
    'disk-scan': '本机目录扫描',
    'home-scan': '用户目录扫描',
    installation: '安装目录'
  }
  const sources = (status.discoverySources ?? []).map((source) => labels[source] || source)
  if (!sources.length) return ''
  return `发现方式：${sources.join('、')}` + (status.candidateCount && status.candidateCount > 1 ? `，共 ${status.candidateCount} 个候选` : '')
}

export function EdaStatus(): React.JSX.Element | null {
  const { status } = useStatus()
  return status ? (
    <span className="shrink-0 px-1 text-muted-foreground" title="设置 → 嘉立创 EDA">
      EDA · {edaLabel(status)}
    </span>
  ) : null
}

export function MakerMindModelsPage(): React.JSX.Element {
  const { status, refresh } = useStatus()
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined)
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)
  const [importDetails, setImportDetails] = useState('')
  const [manualImport, setManualImport] = useState(false)
  const [query, setQuery] = useState('')

  const models = status?.models ?? []
  const activeModel = models.find((model) => model.enabled) ?? null
  const normalizedQuery = query.trim().toLowerCase()
  const visibleModels = normalizedQuery
    ? models.filter((model) =>
        [model.name, model.model, model.base, model.source ?? '']
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)
      )
    : models
  const modelGroups = new Map<string, ModelEntry[]>()
  for (const model of visibleModels) {
    const group = modelGroups.get(model.name) ?? []
    group.push(model)
    modelGroups.set(model.name, group)
  }

  const choose = (model: ModelEntry): void => {
    setSelectedId(model.id)
    setForm({
      id: model.id,
      name: model.name,
      base: model.base,
      model: model.model,
      key: ''
    })
    setMessage('')
  }

  useEffect(() => {
    if (selectedId !== undefined || models.length === 0) {
      return
    }
    choose(models[0]!)
  }, [models, selectedId])

  const add = (): void => {
    setSelectedId(null)
    setForm(blank)
    setMessage('')
    setImportDetails('')
    setManualImport(false)
  }

  const applyCcSwitchImport = async (args: { path?: string }, allowManualFallback: boolean): Promise<void> => {
    if (!window.makerMind) {
      return
    }
    setImporting(true)
    setMessage('正在扫描并读取本机 CC Switch 配置…')
    setMessageIsError(false)
    setImportDetails('')
    setManualImport(false)
    try {
      const result = (await window.makerMind('import-cc-switch', args)) as CcSwitchImportResult
      const next = await refresh()
      const picked =
        next?.models.find((model) => model.id === result.currentModel?.id) ??
        next?.models.find((model) => model.enabled)
      if (picked) {
        choose(picked)
      }
      const details = (result.unsupported ?? [])
        .slice(0, 8)
        .map((item) => `${item.reason}（${item.count} 项）`)
        .join('；')
      setImportDetails(details)
      if (result.imported + result.updated === 0) {
        setMessage(
          `扫描到 ${result.dbName || 'CC Switch 数据库'}，但没有可导入的 OpenAI 兼容配置` +
            (result.skipped ? `，已跳过 ${result.skipped} 项。` : '。')
        )
        setMessageIsError(true)
      } else {
        const counts = [`导入 ${result.imported} 项`, `更新 ${result.updated} 项`]
        if (result.skipped) {
          counts.push(`跳过 ${result.skipped} 项`)
        }
        setMessage(`已从 CC Switch ${counts.join('，')}。`)
      }
    } catch (error) {
      const detail = String(error).replace(/^.*Error: /, '')
      setMessage(detail)
      setMessageIsError(true)
      if (allowManualFallback && detail.includes('未自动找到 CC Switch')) {
        setManualImport(true)
      }
    } finally {
      setImporting(false)
    }
  }

  const importFromCcSwitch = (): Promise<void> => applyCcSwitchImport({}, true)

  const chooseImportDatabase = async (): Promise<void> => {
    if (!window.makerMind) {
      return
    }
    setImporting(true)
    try {
      const chosen = (await window.makerMind('choose-cc-switch-db')) as { path?: string } | undefined
      if (!chosen?.path) return
      setImporting(false)
      await applyCcSwitchImport({ path: chosen.path }, false)
    } catch (error) {
      setMessage(String(error).replace(/^.*Error: /, ''))
      setMessageIsError(true)
    } finally {
      setImporting(false)
    }
  }

  const run = async (
    op: string,
    args: unknown,
    doneMessage: string,
    preferResponse = false
  ): Promise<Status | undefined> => {
    if (!window.makerMind) {
      return undefined
    }
    setBusy(true)
    setMessage('')
    setMessageIsError(false)
    try {
      const response = await window.makerMind(op, args)
      if(op==='test' && form.id){const key=JSON.stringify([form.id,form.base,form.model]);localStorage.setItem('mm.verified.model',key);window.dispatchEvent(new CustomEvent('mm:tested',{detail:key}))}
      const next = await refresh()
      setMessage(
        preferResponse && typeof response === 'string' && response.trim() ? response : doneMessage
      )
      return next
    } catch (error) {
      setMessage(String(error).replace(/^.*Error: /, ''))
      setMessageIsError(true)
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    const next = await run('save', form, '配置已保存，并设为当前模型。')
    if (next?.models[0]) {
      choose(next.models[0])
    }
  }

  const setCurrent = async (): Promise<void> => {
    if (!status || !selectedId) {
      return
    }
    const ids = [selectedId, ...status.models.map((model) => model.id).filter((id) => id !== selectedId)]
    await run('set-pool', { enabled: false }, '已切换为手动选择模型。')
    const next = await run('reorder', { ids }, '已切换当前模型；后续新请求将使用它。')
    const picked = next?.models.find((model) => model.id === selectedId)
    if (picked) {
      choose(picked)
    }
  }

  const toggleEnabled = async (): Promise<void> => {
    const selected = models.find((model) => model.id === selectedId)
    if (!selected) {
      return
    }
    const next = await run(
      'set-model-enabled',
      { id: selected.id, enabled: !selected.enabled },
      selected.enabled ? '已停用该配置。' : '已启用该配置。'
    )
    const updated = next?.models.find((model) => model.id === selected.id)
    if (updated) {
      choose(updated)
    }
  }

  const remove = async (): Promise<void> => {
    const selected = models.find((model) => model.id === selectedId)
    if (!selected || !window.confirm(`删除模型配置“${selected.name}”？`)) {
      return
    }
    const next = await run('remove', { id: selected.id }, '配置已删除。')
    if (next?.models[0]) {
      choose(next.models[0])
    } else {
      add()
    }
  }

  if (!status) {
    return (
      <SettingsGroup title="模型">
        <p className="p-4 text-sm text-muted-foreground">正在读取模型配置…</p>
      </SettingsGroup>
    )
  }

  const selected = models.find((model) => model.id === selectedId)
  const isNew = selectedId === null

  return (
    <div className="grid gap-4 @min-[760px]:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="border-b border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">模型供应商</div>
              <div className="mt-0.5 text-2xs text-muted-foreground">
                当前：{activeModel ? activeModel.name : '未选择'}
              </div>
            </div>
            <Button type="button" size="icon-sm" variant="outline" onClick={add} title="添加供应商">
              <Plus className="size-3.5" />
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 w-full justify-start"
            disabled={busy || importing}
            onClick={() => void importFromCcSwitch()}
          >
            <Download className={cn('size-3.5', importing && 'animate-pulse')} />
            {importing ? '正在扫描本机配置…' : '从 CC Switch 导入'}
          </Button>
          {manualImport ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="mt-1 w-full justify-start"
              disabled={busy || importing}
              onClick={() => void chooseImportDatabase()}
            >
              选择 CC Switch 数据库
            </Button>
          ) : null}
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              className="h-8 pl-8 text-xs"
              placeholder="搜索供应商、模型或地址"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        <div className="grid gap-1 p-2">
          {[...modelGroups.entries()].map(([groupName, groupModels]) => (
            <div key={groupName} className="grid gap-1">
              <div className="flex items-center justify-between px-2 pb-0.5 pt-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                <span className="truncate">{groupName}</span>
                <span className="shrink-0">{groupModels.length}</span>
              </div>
              {groupModels.map((model) => {
                const active = activeModel?.id === model.id
                const picked = selectedId === model.id
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => choose(model)}
                    className={cn(
                      'w-full rounded-md border px-2.5 py-2 text-left transition-colors',
                      picked
                        ? 'border-foreground/35 bg-accent'
                        : 'border-transparent hover:border-border hover:bg-accent/50'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {model.model.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {model.model}
                      </span>
                      {active ? <Check className="size-3.5 text-status-success" /> : null}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-2xs text-muted-foreground">
                      <span>{active ? '当前模型' : model.enabled ? '可切换' : '已停用'}</span>
                      <span>·</span>
                      <span>{capabilityLabel(model.capability)}</span>
                      <span>·</span>
                      <span className="truncate">{hostOf(model.base)}</span>
                    </div>
                    {model.source === 'ccswitch' ? (
                      <div className="mt-1 text-2xs text-muted-foreground">来源：本机 CC Switch</div>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ))}
          {models.length === 0 ? (
            <p className="px-2 py-4 text-xs leading-relaxed text-muted-foreground">
              还没有模型配置。可从本机 CC Switch 导入，或点击右上角加号手动添加。
            </p>
          ) : null}
          {models.length > 0 && visibleModels.length === 0 ? (
            <p className="px-2 py-4 text-xs leading-relaxed text-muted-foreground">
              没有匹配“{query.trim()}”的模型配置。
            </p>
          ) : null}
        </div>
      </aside>

      <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {isNew ? '添加模型供应商' : selected?.name || '模型配置'}
            </div>
            <div className="mt-0.5 text-2xs text-muted-foreground">
              {selected && activeModel?.id === selected.id
                ? '当前会话和新对话默认使用此模型'
                : '保存后可设为当前模型'}
            </div>
          </div>
          {selected && activeModel?.id !== selected.id && selected.enabled ? (
            <Button type="button" size="sm" disabled={busy} onClick={() => void setCurrent()}>
              设为当前模型
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 p-4">
          <label className="grid gap-1.5 text-xs">
            <span className="font-medium">供应商名称</span>
            <Input
              value={form.name}
              disabled={busy}
              placeholder="例如：DeepSeek、通义千问、Ollama 本机"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-xs">
            <span className="font-medium">API Base URL</span>
            <Input
              value={form.base}
              disabled={busy}
              placeholder="例如：https://api.deepseek.com/v1"
              onChange={(event) => setForm({ ...form, base: event.target.value.trim() })}
            />
          </label>
          <label className="grid gap-1.5 text-xs">
            <span className="font-medium">模型 ID</span>
            <Input
              value={form.model}
              disabled={busy}
              placeholder="例如：deepseek-chat"
              onChange={(event) => setForm({ ...form, model: event.target.value.trim() })}
            />
          </label>
          <label className="grid gap-1.5 text-xs">
            <span className="font-medium">API Key</span>
            <Input
              type="password"
              autoComplete="off"
              value={form.key}
              disabled={busy}
              placeholder={form.id ? '留空则保留已保存的密钥' : '输入模型服务访问密钥'}
              onChange={(event) => setForm({ ...form, key: event.target.value.trim() })}
            />
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void run('test', form, '连接成功。', true)}
            >
              测试连接
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void run('test-tools', form, '工具调用检测完成。', true)}
            >
              测试工具调用
            </Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
              保存并设为当前
            </Button>
            {selected ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void toggleEnabled()}
              >
                {selected.enabled ? '停用' : '启用'}
              </Button>
            ) : null}
            {selected ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={busy}
                onClick={() => void remove()}
              >
                <Trash2 className="size-3.5" />
                删除
              </Button>
            ) : null}
          </div>

          {message ? (
            <p
              role={messageIsError ? 'alert' : 'status'}
              className={cn(
                'text-xs',
                messageIsError ? 'text-destructive' : 'text-muted-foreground'
              )}
            >
              {message}
            </p>
          ) : null}
          {importDetails ? (
            <details className="rounded-md border border-border px-3 py-2 text-2xs text-muted-foreground">
              <summary className="cursor-pointer select-none">查看跳过原因</summary>
              <p className="mt-2 leading-relaxed">{importDetails}</p>
            </details>
          ) : null}
          {status.error ? <p className="text-xs text-destructive">{status.error}</p> : null}
        </div>
      </section>
    </div>
  )
}

export function MakerMindEdaPage(): React.JSX.Element {
  const { status: s, refresh } = useStatus()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState('')
  const [projectsOpen, setProjectsOpen] = useState(false)

  const run = async (op: string, args: unknown = {}, readResult = false): Promise<void> => {
    if (!window.makerMind) {
      return
    }
    setBusy(true)
    setMessage('正在处理…')
    if (readResult) {
      setResult('')
    }
    try {
      const response =
        op === 'open-project'
          ? await openMakerMindProject()
          : await window.makerMind(op, args)
      if (readResult) {
        setResult(
          typeof response === 'object'
            ? JSON.stringify(response, null, 2)
            : response || '已完成'
        )
      }
      setMessage(
        op === 'open'
          ? '已请求启动嘉立创 EDA。'
          : op === 'choose-eda-exe'
            ? '已更新客户端位置并重新检测。'
            : '操作已完成。'
      )
      await refresh()
    } catch (error) {
      setMessage(String(error).replace(/^.*Error: /, ''))
    } finally {
      setBusy(false)
    }
  }

  if (!s) {
    return (
      <SettingsGroup title="嘉立创 EDA">
        <p className="p-4 text-sm text-muted-foreground">正在检测本机嘉立创 EDA…</p>
      </SettingsGroup>
    )
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 rounded-full',
                  s.selected && !s.fault ? 'bg-status-success' : 'bg-muted-foreground/40'
                )}
              />
              {edaLabel(s)}
            </div>
            <div className="mt-1 break-all text-xs text-muted-foreground">
              {s.exe || '未检测到客户端安装位置'}
              {s.version ? ` · 官方 CLI ${s.version}` : ''}
            </div>
            {edaDiscoveryLabel(s) ? (
              <div className="mt-1 text-2xs text-muted-foreground">{edaDiscoveryLabel(s)}</div>
            ) : null}
            {s.account ? (
              <div className="mt-1 text-2xs text-muted-foreground">
                {s.account.loggedIn
                  ? `嘉立创账号：${s.account.displayName || '已登录'}（沿用 EDA 客户端）`
                  : '嘉立创 EDA 未检测到登录账号'}
              </div>
            ) : null}
          </div>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void run('refresh')}
            title="刷新连接状态"
          >
            <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />
          </Button>
        </div>

        <div className="mt-4 rounded-md border border-border px-3 py-2">
          <div className="text-2xs text-muted-foreground">当前工程</div>
          <div className="mt-1 text-sm font-medium">{s.project || '尚未打开工程'}</div>
          {s.path ? (
            <div className="mt-1 break-all text-2xs text-muted-foreground">{s.path}</div>
          ) : null}
        </div>

        <EnvironmentSettings />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setProjectsOpen(true)}
          >
            从嘉立创工作区选择
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run('choose-eda-exe')}
          >
            更改客户端位置
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run('refresh')}
          >
            重新检测
          </Button>
        </div>

        <div className="mt-4 grid gap-2">
          <label className="text-xs font-medium" htmlFor="makermind-eda-window">
            当前编辑器窗口
          </label>
          <select
            id="makermind-eda-window"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={s.selected}
            disabled={busy || s.windows.length === 0}
            onChange={(event) => void run('select', { id: event.target.value })}
          >
            <option value="">选择窗口</option>
            {s.windows.map((id) => (
              <option key={id} value={id}>
                {s.labels?.[id] || id}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            ['project', '读取当前工程'],
            ['components', '读取当前页器件'],
            ['nets', '读取 PCB 网络']
          ].map(([which, label]) => (
            <Button
              key={which}
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !s.selected}
              onClick={() => void run('read', { which }, true)}
            >
              {label}
            </Button>
          ))}
        </div>

        {message ? (
          <p className="mt-3 text-xs text-muted-foreground">{message}</p>
        ) : null}
        {s.error ? <p className="mt-2 text-xs text-destructive">{s.error}</p> : null}
        {result ? (
          <pre className="mt-3 max-h-64 overflow-auto rounded-md bg-muted/50 p-3 text-xs">
            {result}
          </pre>
        ) : null}
      </div>
      <MakerMindProjectPickerDialog
        open={projectsOpen}
        onOpenChange={setProjectsOpen}
        onOpened={() => void refresh()}
      />
    </div>
  )
}

export function Connections(): React.JSX.Element {
  return <MakerMindModelsPage />
}

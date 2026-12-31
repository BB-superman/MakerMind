import { ExtensionMarket, SliceSettings } from './ExtensionMarket'
import { openMcpServersSettings } from '../settings/navigation/open-mcp-servers-settings'
import { useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { openAgentSessionHistoryModal } from '@/components/right-sidebar/ai-vault/panel/agent-session-history-modal'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import { pages, navigate, type Page } from './mm-navigation'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { RequirementsPanel } from './RequirementsPanel'
import { DevelopmentPlan } from './DevelopmentPlan'

type Row = {
  id: string
  title?: string
  name?: string
  state: string
  stage?: string
  kind?: string
  projectName?: string
  blocked?: string
  resultRef?: { candidatePath?: string }
  progress?: { percent: number; message?: string; completed?: number; total?: number }
  error?: { message: string }
  checkpoint?: { id: string; name: string }
  candidatePath?: string
  updatedAt: number
  changeCount?: number
  canCancel?: boolean
  canResume?: boolean
  canRetry?: boolean
  canReapply?: boolean
}
type Snapshot = {
  project?: string
  path?: string
  uuid?: string
  changes: Row[]
  queue: Row[]
  productTasks: Row[]
  findings?: number
}
type Block = {
  enabled?: boolean
  id: string
  name: string
  title?: string
  description?: string
  license?: string
  version: string
  instructionSha256?: string
  instructionPath?: string
  evidence?: string
  source?: { sha256: string; license: string; recipePath: string }
  ports?: unknown[]
  parameters?: Array<{ name: string; default: string }>
  constraints?: { requiresDeviceBinding: boolean }
}
const checks = [
  ['review', '工程体检'],
  ['bom', '物料清单 BOM'],
  ['simulation', '电路仿真'],
  ['collab', '电子、结构与固件协同'],
  ['release', '发布检查']
] as const
const actions = [
  ['canCancel', 'task-cancel', '取消'],
  ['canResume', 'task-resume', '继续'],
  ['canRetry', 'task-retry', '重试'],
  ['canReapply', 'task-reapply', '重新应用']
] as const
const labels: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  interrupted: '已中断',
  failed: '失败',
  completed: '已完成',
  verified: '已回读验证',
  rolledBack: '已回滚',
  proposed: '待确认',
  cancelled: '已取消',
  applying: '应用中',
  verifying: '验证中',
  copying: '复制中',
  discarded: '已放弃'
}
async function call(op: string, args?: unknown) {
  if (!window.makerMind) throw Error('本地服务不可用')
  return window.makerMind(op, args)
}
function ChatList({ query }: { query: string }) {
  const id = useAppStore((s) => s.activeWorktreeId)
  const tabs = useAppStore((s) => (id ? s.tabsByWorktree[id] : undefined))?.filter(
    (t) => t.viewMode === 'chat'
  )
  const active = useAppStore((s) => s.activeTabId)
  if (!id) return <p>请先打开工程</p>
  const reveal = () => {
    window.dispatchEvent(new Event('mm:workspace'))
    updateMakerMindWorkbenchLayout({ chatOpen: true })
  }
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          reveal()
          void startThread(
            { id, hostId: LOCAL_EXECUTION_HOST_ID },
            () => useAppStore.getState().activeWorktreeId !== id
          ).catch((e) => toast.error(String(e)))
        }}
      >
        新建对话
      </Button>
      {tabs?.length ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            reveal()
            openAgentSessionHistoryModal({
              workspace: { worktreeId: id, executionHostId: LOCAL_EXECUTION_HOST_ID },
              chatTabId: tabs.find((t) => t.id === active)?.id || tabs[0].id,
              initialQuery: query,
              alongside: true
            })
          }}
        >
          搜索历史对话
        </Button>
      ) : null}
      {tabs?.map((t) => {
        const title = t.customTitle || t.generatedTitle || t.title || '工程对话'
        return title.toLowerCase().includes(query) ? (
          <Button
            className="justify-start"
            key={t.id}
            variant={active === t.id ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => {
              reveal()
              useAppStore.getState().setActiveTab(t.id)
            }}
          >
            <span className="truncate">{title}</span>
          </Button>
        ) : null
      })}
    </>
  )
}
export function MakerMindPanel({ page,onBack }: { page: Page;onBack?:()=>void }) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [section, selectSection] = useState('电路模块')
  const library = section === '电路模块' || section === 'Skill'
  const [github, setGithub] = useState('')
  const [catalog, setCatalog] = useState<Block[]>([])
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, show] = useState('')
  const [revision, refresh] = useState(0)
  const [request, confirm] = useState<{ label: string; op: string; id: string }>()
  useEffect(() => {
    let seq = 0
    function read() {
      const n = ++seq
      void call('rail-status')
        .then((data) => {
          if (n === seq) setSnapshot(data)
        })
        .catch((e) => {
          if (n === seq) {
            setSnapshot(undefined)
            fail(String(e))
          }
        })
    }
    read()
    const off = window.makerMindOn?.('mm:rail-status-changed', read)
    window.addEventListener('focus', read)
    return () => {
      seq++
      off?.()
      window.removeEventListener('focus', read)
    }
  }, [revision])
  useEffect(() => {
    confirm(undefined)
    show('')
    search('')
  }, [snapshot?.path, snapshot?.uuid])
  useEffect(() => {
    if (page === 'mmModules')
      void Promise.all([call('block-list'), call('skills-list')])
        .then(([blocks, skills]) => setCatalog([...blocks, ...skills]))
        .catch((e) => fail(String(e)))
  }, [page, revision])
  async function run(op: string, id: string) {
    setBusy(true)
    fail('')
    show('')
    confirm(undefined)
    try {
      if (op.startsWith('task-') || op === 'checkpoint-restore' || op === 'diff-compare') {
        const now: Snapshot = await call('rail-status')
        if (op.startsWith('task-') && snapshot?.productTasks.some(t => t.id === id)) {
          const task = now.productTasks.find(t => t.id === id)
          if (!task || !actions.some(([key, action]) => op === action && task[key]))
            throw Error(task?.blocked || '任务状态已变化，请重新选择')
        } else if (!now.path || now.path !== snapshot?.path || now.uuid !== snapshot?.uuid)
          throw Error('工程已切换，请重新选择')
      }
      const value = await call(
        op,
        op === 'block-instantiate'
          ? { projectName: 'Module-' + Date.now(), modules: [{ blockId: id }] }
          : { id }
      )
      if (op === 'skill-import') {
        setGithub('')
        search('')
        show('已导入，请展开 Skill 查看说明和启用状态')
      } else if (op === 'skill-inspect') show(value.text)
      else if (op === 'diff-compare')
        show(
          JSON.stringify(
            {
              状态: value.state,
              计划: value.expected,
              实测: value.actual,
              计划外变化: value.unexpected,
              文件: value.changedFiles
            },
            null,
            2
          )
        )
      else if (op === 'block-instantiate') {
        show('候选回读结果 ' + value.validation.status + '\n' + value.candidatePath)
        toast.success('独立候选已创建')
      } else
        show('操作返回 ' + (value?.status || value?.state || value?.task?.state || '请核对列表'))
      refresh((n) => n + 1)
    } catch (e) {
      fail(String(e))
    } finally {
      setBusy(false)
    }
  }
  const rows = page === 'mmTasks' ? snapshot && [...snapshot.productTasks, ...snapshot.queue] : snapshot?.changes
  const q = query.trim().toLowerCase()
  const matches = catalog.filter(b =>
    Boolean(b.source) === (section === '电路模块') &&
    [b.id, b.name, b.title, b.description].join(' ').toLowerCase().includes(q)
  )
  return (
    <section className="flex min-w-0 flex-1 flex-col border-r border-sidebar-border bg-sidebar text-xs text-sidebar-foreground">
      <header className="flex h-10 shrink-0 items-center justify-between border-b px-3">
        <strong>{pages.find((p) => p.id === page)?.label}</strong>
        <Button size="sm" variant="ghost" onClick={onBack??(()=>navigate())}>
          {onBack?'关闭':'返回工程'}
        </Button>
      </header>
      <div className="flex min-h-0 flex-col gap-2 overflow-auto p-3 [&>*]:shrink-0">
        <div className="flex items-center justify-between">
          <span className="truncate">{snapshot?.project || '未打开工程'}</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              fail('')
              refresh((n) => n + 1)
            }}
          >
            刷新列表
          </Button>
        </div>
        {page === 'mmModules' && (
          <nav aria-label="扩展中心" className="grid grid-cols-2 gap-1">
            {['电路模块', 'Skill', '嘉立创扩展', '专业工具'].map(name => (
              <Button key={name} size="sm" aria-pressed={section === name}
                variant={section === name ? 'default' : 'outline'}
                onClick={() => {
                  selectSection(name)
                  search('')
                  confirm(undefined)
                  show('')
                }}>
                {name}
              </Button>
            ))}
          </nav>
        )}
        {(page === 'mmChats' || (page === 'mmModules' && library)) && (
          <input
            className="rounded border bg-background p-2"
            placeholder={page === 'mmChats' ? '搜索工程对话' : '搜索' + section}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {error && (
          <p role="alert" className="break-all text-destructive">
            {error}
          </p>
        )}
        {busy && <p role="status">正在处理…</p>}
        {result && (
          <div className="rounded border p-2">
            <button onClick={() => show('')}>关闭结果</button>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">
              {result}
            </pre>
          </div>
        )}
        {page === 'mmChats' && <ChatList query={q} />}
        {page === 'mmRequirements' && (snapshot?.project
          ? <RequirementsPanel key={snapshot.path || snapshot.uuid} revision={revision} />
          : <p>打开工程后可查看和编辑需求。</p>)}
        {page === 'mmReview' && (
          <>
            <p className="text-muted-foreground">
              {snapshot?.findings === undefined
                ? '暂无当前工程体检记录'
                : '上次体检发现 ' + snapshot.findings + ' 项'}{' '}
              · 进入检查台后手动运行
            </p>
            {checks.map(([id, label]) => (
              <Button
                key={id}
                disabled={!snapshot?.project}
                className="justify-start"
                size="sm"
                variant="ghost"
                onClick={() => {
                  updateMakerMindWorkbenchLayout({ designOpen: true, inspectorOpen: true })
                  window.dispatchEvent(new CustomEvent('mm:inspect', { detail: id }))
                }}
              >
                {label}
              </Button>
            ))}
          </>
        )}
        {page === 'mmTasks' && <DevelopmentPlan />}
        {(page === 'mmTasks' || page === 'mmChanges') && snapshot && !rows?.length && (
          <p>{page === 'mmTasks' ? '暂无产品开发或当前工程任务' : snapshot.path ? '当前工程暂无变更副本记录' : '请打开本地工程查看副本记录'}</p>
        )}
        {(page === 'mmTasks' || page === 'mmChanges') &&
          rows?.map((row, index) => (
            <article key={row.id} className="space-y-2 rounded border p-2 break-all">
              {page === 'mmTasks' && (index === 0 || index === snapshot?.productTasks.length) && (
                <h3 className="border-b pb-2 font-medium text-muted-foreground">
                  {row.kind === 'climate-build' ? '产品开发 · 全部立项会话' : '当前工程 · 受控变更'}
                </h3>
              )}
              {row.kind === 'climate-build' && <p>{row.projectName} · {row.id.slice(0, 8)}</p>}
              <strong>
                {row.title || row.checkpoint?.name || String(row.changeCount) + ' 项变更'}
              </strong>
              <p>
                {labels[row.state] || row.state} · {new Date(row.updatedAt).toLocaleString()}
              </p>
              {row.progress && (
                <p>
                  {row.progress.message || row.stage} · {row.progress.percent}%
                  {row.kind === 'climate-build' && (
                    <>
                      <progress className="block w-full" aria-label="开发进度" max={100} value={row.progress.percent} />
                      已完成 {row.progress.completed}/{row.progress.total} 阶段
                      {row.state === 'completed' && ' · 制造资格未开放'}
                    </>
                  )}
                </p>
              )}
              {row.blocked && <p>{row.blocked}</p>}
              {row.resultRef?.candidatePath && <details><summary>副本位置</summary><code className="select-text">{row.resultRef.candidatePath}</code></details>}
              {row.error && <p className="text-destructive">{row.error.message}</p>}
              {row.candidatePath && <p className="text-muted-foreground">{row.candidatePath}</p>}
              <div className="flex flex-wrap gap-1">
                {page === 'mmChanges' && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    size="sm"
                    onClick={() => void run('diff-compare', row.id)}
                  >
                    查看差异
                  </Button>
                )}
                {row.checkpoint && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      confirm({
                        label: '用基线覆盖此候选副本',
                        op: 'checkpoint-restore',
                        id: row.checkpoint!.id
                      })
                    }
                  >
                    恢复检查点
                  </Button>
                )}
                {actions.map(
                  ([key, op, label]) =>
                    row[key] && (
                      <Button
                        key={key}
                        disabled={busy}
                        variant="outline"
                        size="sm"
                        onClick={() => confirm({ op, label: label + (row.kind === 'climate-build' ? '原立项任务' : '此副本任务'), id: row.id })}
                      >
                        {label}
                      </Button>
                    )
                )}
              </div>
              {(request?.id === row.id || (request && request.id === row.checkpoint?.id)) &&
                request && (
                  <div>
                    {request.label}？
                    <Button size="sm" onClick={() => void run(request.op, request.id)}>
                      确认
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => confirm(undefined)}>
                      返回
                    </Button>
                  </div>
                )}
            </article>
          ))}
        {page === 'mmModules' && section === '专业工具' && (
          <div className="space-y-3 rounded border p-3">
            <strong>本地 MCP 服务</strong>
            <p>在设置中配置服务。组合板版本页提供 STEP 检查和本地切片入口。</p>
            <Button size="sm" variant="outline" onClick={() => openMcpServersSettings({kind:'local'})}>管理 MCP 服务</Button>
            <SliceSettings />
          </div>
        )}
        {page === 'mmModules' && section === '嘉立创扩展' && <ExtensionMarket revision={revision} />}
        {page === 'mmModules' && section === '电路模块' && (
          <p>展开模块查看端口和默认参数。确认创建后，结果保存在独立候选副本中。</p>
        )}
        {page === 'mmModules' && section === 'Skill' && (
          <div className="space-y-2 rounded border p-2">
            <strong>导入聊天 Skill</strong>
            <p>导入后展开条目，查看说明并启用到聊天。仅加载说明，不运行第三方脚本。</p>
            <input className="w-full rounded border bg-transparent p-2" aria-label="GitHub Skill 地址"
              placeholder="GitHub 仓库、目录或 SKILL.md 链接" value={github} onChange={e=>setGithub(e.target.value)} />
            <Button size="sm" disabled={busy||!github.trim()} onClick={()=>void run('skill-import',github.trim())}>从 GitHub 导入</Button>
          </div>
        )}
        {page === 'mmModules' && library && q && !matches.length && <p>没有匹配的{section}</p>}
        {page === 'mmModules' && library &&
          matches
            .map((b) => (
              <details key={section + b.id} className="rounded border p-2 break-all">
                <summary className="cursor-pointer">
                  {b.source ? '模块' : 'Skill'} · {b.title || b.name}
                </summary>
                <p>
                  {b.description || b.name} · {b.version}
                </p>
                <details className="my-2 text-muted-foreground">
                  <summary className="cursor-pointer">来源与许可</summary>
                  <p>{b.source?.recipePath || b.instructionPath}</p>
                <p>
                  {b.source?.license || b.license || '许可未知'} · SHA-256{' '}
                  {b.source?.sha256 || b.instructionSha256}
                </p>
                </details>
                {b.source ? (
                  <>
                    <p>端口 {JSON.stringify(b.ports)}</p>
                    {b.parameters?.map((p) => (
                      <p key={p.name}>
                        {p.name} = {p.default}
                      </p>
                    ))}
                    {b.constraints?.requiresDeviceBinding ? (
                      <p>需要外部器件绑定，暂不支持创建</p>
                    ) : request?.id === b.id ? (
                      <>
                        <p>使用默认参数创建独立副本？</p>
                        <Button size="sm" onClick={() => void run(request.op, b.id)}>
                          确认创建
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => confirm(undefined)}>
                          取消
                        </Button>
                      </>
                    ) : (
                      <Button
                        disabled={busy}
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          confirm({ label: b.name, id: b.id, op: 'block-instantiate' })
                        }
                      >
                        创建独立候选
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <p>{b.evidence}</p>
                    {typeof b.enabled === 'boolean' && (
                      <Button size="sm" disabled={busy} onClick={()=>void run('skill-toggle',b.id)}>
                        {b.enabled?'停用':'启用到聊天'}
                      </Button>
                    )}
                    <Button
                      disabled={busy}
                      variant="outline"
                      size="sm"
                      onClick={() => void run('skill-inspect', b.id)}
                    >
                      查看说明
                    </Button>
                  </>
                )}
              </details>
            ))}
      </div>
    </section>
  )
}

import { useCallback, useEffect, useState } from 'react'
import type React from 'react'
import { FolderOpen, PanelLeftClose, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { MakerMindCreateEdaProjectDialog } from '@/components/onboarding/landing/MakerMindCreateEdaProjectDialog'
import { MakerMindProjectPickerDialog } from '@/components/onboarding/landing/MakerMindProjectPickerDialog'
import { useSidebarResize } from '@/hooks/useSidebarResize'
import { setSidebarLiveWidth } from './sidebar-live-width'
import { SidebarResizeSeam } from './SidebarResizeSeam'
import { appStoreActions } from '@/store/actions'
import { openMakerMindProject } from '@/lib/makermind-open-project'

type EdaStatus = {
  windows: string[]
  selected: string
  running: boolean
  exe?: string
  version?: string
  labels?: Record<string, string>
  project?: string
  path?: string
  account?: { loggedIn: boolean; displayName: string }
  fault: string
}

function getConnectionLabel(status: EdaStatus | null, loading: boolean): string {
  if (loading) return '正在检查嘉立创 EDA…'
  if (!status) return '本地连接服务不可用'
  if (status.fault) return status.fault
  if (status.selected) return '已连接'
  if (status.windows.length > 1) return '检测到多个窗口，请选择目标窗口'
  if (status.windows.length === 1) return '正在连接 EDA 窗口'
  if (status.running) return '客户端已启动，等待可用窗口'
  return status.exe ? '嘉立创 EDA 未启动' : '未检测到嘉立创 EDA'
}

export function MakerMindProjectSidebar(): React.JSX.Element {
  const sidebarWidth = useAppStoreKey('sidebarWidth')
  const sidebarOpen = useAppStoreKey('sidebarOpen')
  const { onResizeStart, containerRef } = useSidebarResize<HTMLDivElement>({
    isOpen: sidebarOpen,
    width: sidebarWidth,
    minWidth: 220,
    maxWidth: 500,
    deltaSign: 1,
    setWidth: appStoreActions.setSidebarWidth,
    onDraftWidthChange: setSidebarLiveWidth
  })
  const [status, setStatus] = useState<EdaStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)

  const refresh = useCallback(async (force = false) => {
    if (!window.makerMind) {
      setStatus(null)
      setLoading(false)
      return
    }
    try {
      if (force) {
        await window.makerMind('refresh')
      }
      setStatus(await window.makerMind('status'))
      setError('')
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh(false)
    const timer = window.setInterval(() => void refresh(false), 8000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const run = async (
    op: 'open' | 'open-project' | 'login-eda',
    projectPath?: string
  ): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy(true)
    setError('')
    try {
      if (op === 'open-project') {
        await openMakerMindProject(projectPath)
      } else {
        await window.makerMind(op)
      }
      await refresh(false)
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy(false)
    }
  }

  const connectionLabel = getConnectionLabel(status, loading)
  const connected = Boolean(status?.selected)

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex h-full min-h-0 shrink-0',
        !sidebarOpen && 'pointer-events-none overflow-hidden opacity-0'
      )}
      style={{ width: sidebarOpen ? sidebarWidth : 0 }}
    >
      <section className="flex h-full min-h-0 w-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <header className="flex h-10 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
          <h2 className="text-xs font-semibold">嘉立创工程</h2>
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="刷新连接状态"
              title="刷新连接状态"
              disabled={loading || busy}
              onClick={() => void refresh(true)}
            >
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="收起侧边栏"
              title="收起侧边栏"
              onClick={() => appStoreActions.setSidebarOpen(false)}
            >
              <PanelLeftClose className="size-3.5" />
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <div className="flex items-start gap-2.5 rounded-md border border-sidebar-border bg-sidebar-accent/30 p-3">
            <span
              aria-hidden="true"
              className={cn(
                'mt-1 size-2 shrink-0 rounded-full',
                connected ? 'bg-status-success' : 'bg-muted-foreground/50'
              )}
            />
            <div className="min-w-0">
              <div className="text-xs font-medium">{connectionLabel}</div>
              <div className="mt-1 truncate text-2xs text-muted-foreground" title={status?.exe}>
                {status?.version
                  ? `专业版 ${status.version}`
                  : (status?.exe ?? '通过官方 CLI 检测本地客户端')}
              </div>
              {status?.account ? (
                <div className="mt-1 truncate text-2xs text-muted-foreground">
                  {status.account.loggedIn
                    ? `嘉立创账号：${status.account.displayName || '已登录'}（沿用 EDA 客户端）`
                    : '嘉立创 EDA 未检测到登录账号'}
                </div>
              ) : null}
            </div>
          </div>

          {status && status.windows.length > 0 && !status.selected ? (
            <div className="mt-3 grid gap-1">
              <p className="px-1 text-2xs text-muted-foreground">选择要连接的窗口</p>
              {status.windows.map((id) => (
                <Button
                  key={id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-auto min-h-8 justify-start whitespace-normal px-2 text-left text-xs"
                  onClick={() => {
                    if (!window.makerMind) return
                    setBusy(true)
                    setError('')
                    void window
                      .makerMind('select', { id })
                      .then(() => window.makerMind?.('status'))
                      .then((next) => next && setStatus(next))
                      .catch((cause: unknown) => setError(String(cause).replace(/^.*Error: /, '')))
                      .finally(() => setBusy(false))
                  }}
                >
                  <span className="min-w-0 truncate">{status.labels?.[id] || id}</span>
                </Button>
              ))}
            </div>
          ) : null}

          <div className="mt-4 rounded-md border border-sidebar-border p-3">
            <div className="text-2xs font-medium text-muted-foreground">当前工程</div>
            <div className="mt-1 break-words text-sm font-medium">
              {status?.project || '尚未打开工程'}
            </div>
            <p className="mt-2 text-2xs leading-relaxed text-muted-foreground">
              工程由嘉立创 EDA 管理。连接后，可在聊天中查询当前工程信息。
            </p>
          </div>

          <div className="mt-3 grid gap-2">
            {status?.path ? (
              <Button
                type="button"
                size="sm"
                className="w-full justify-start"
                disabled={busy || !status.exe}
                onClick={() => void run('open-project', status.path)}
              >
                <FolderOpen className="size-3.5" />
                {busy ? '正在处理…' : '继续当前工程'}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={status?.path ? 'outline' : 'default'}
              className="w-full justify-start"
              disabled={busy || !status?.exe}
              onClick={() => setProjectsOpen(true)}
            >
              <FolderOpen className="size-3.5" />
              {busy ? '正在处理…' : status?.path ? '打开其他工程' : '打开嘉立创工程'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start"
              disabled={busy || !status?.exe}
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-3.5" />
              新建嘉立创工程（Beta）
            </Button>
          </div>

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-destructive/30 px-2.5 py-2 text-2xs text-destructive"
            >
              {error}
            </p>
          ) : null}
        </div>
        <MakerMindCreateEdaProjectDialog
          open={createOpen}
          onOpenChange={(open) => {
            setCreateOpen(open)
            if (!open) void refresh()
          }}
        />
        <MakerMindProjectPickerDialog
          open={projectsOpen}
          onOpenChange={setProjectsOpen}
          onOpened={() => void refresh(false)}
        />
      </section>
      {sidebarOpen ? (
        <SidebarResizeSeam drawerCoversSeam={false} onResizeStart={onResizeStart} />
      ) : null}
    </div>
  )
}

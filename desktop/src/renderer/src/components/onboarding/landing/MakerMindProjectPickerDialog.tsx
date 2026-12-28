import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError, DialogWarning } from '@/components/ui/dialog-parts'
import {
  bindMakerMindProject,
  openMakerMindProject,
  type MakerMindOpenProjectResult
} from '@/lib/makermind-open-project'

export type EdaWorkspaceProject = {
  uuid: string
  name: string
  teamUuid: string
  teamName: string
  folderPath: string
  lastModifiedAt: string
}

type ProjectList = {
  account?: { loggedIn: boolean; displayName: string }
  workspace?: { uuid: string; name: string }
  teams?: number
  projects: EdaWorkspaceProject[]
}

function shortFolder(folderPath: string): string {
  return folderPath
    .split(' / ')
    .map((part) => part.split(/[\\/]/).filter(Boolean).pop() || '')
    .filter(Boolean)
    .join(' / ')
}

export function MakerMindProjectPickerDialog({
  open,
  onOpenChange,
  onOpened
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpened?: () => void
}): React.JSX.Element {
  const [list, setList] = useState<ProjectList>()
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async (): Promise<void> => {
    if (!window.makerMind) {
      setError('MakerMind 本地服务不可用，请重启应用')
      return
    }
    setLoading(true)
    setError('')
    setNotice('')
    try {
      setList((await window.makerMind('list-eda-projects')) as ProjectList)
    } catch (cause) {
      setList(undefined)
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setBusy('')
    void load()
  }, [load, open])

  const openProject = async (project: EdaWorkspaceProject): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy(project.uuid)
    setError('')
    try {
      const result = (await window.makerMind('open-eda-project', {
        uuid: project.uuid
      })) as MakerMindOpenProjectResult
      await bindMakerMindProject(result)
      onOpened?.()
      onOpenChange(false)
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy('')
    }
  }

  const chooseLocalFile = async (): Promise<void> => {
    if (busy) return
    setBusy('local')
    setError('')
    try {
      const result = await openMakerMindProject()
      if (result?.project) {
        onOpened?.()
        onOpenChange(false)
      }
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy('')
    }
  }

  const launch = async (): Promise<void> => {
    if (!window.makerMind || busy) return
    setBusy('launch')
    setError('')
    setNotice('')
    try {
      const result = (await window.makerMind('login-eda')) as
        | { alreadyLoggedIn?: boolean; displayName?: string }
        | undefined
      if (result?.alreadyLoggedIn) {
        await load()
        setNotice(
          `嘉立创 EDA 当前已登录${result.displayName ? `：${result.displayName}` : ''}，已刷新工程列表。`
        )
      } else {
        setNotice('已由嘉立创 EDA 桌面客户端打开登录窗口。登录完成后请返回并刷新工程列表。')
      }
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy('')
    }
  }

  const normalized = query.trim().toLowerCase()
  const projects = (list?.projects ?? []).filter((project) =>
    [project.name, project.teamName, project.folderPath].join(' ').toLowerCase().includes(normalized)
  )

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size="form">
        <DialogHeader>
          <DialogTitle>打开嘉立创工程</DialogTitle>
          <DialogDescription size="compact">
            工程列表来自正在运行的嘉立创 EDA 官方工作区接口，个人工程沿用嘉立创 EDA 当前的登录会话。
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {list ? (
            <div className="rounded-md border border-border px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {list.account?.loggedIn
                    ? `嘉立创账号：${list.account.displayName || '已登录'}`
                    : '未检测到嘉立创登录账号'}
                </span>
                <span className="text-muted-foreground">
                  {list.workspace?.name || '当前工作区'} · {list.projects.length} 个工程
                </span>
              </div>
              <p className="mt-1 text-2xs leading-relaxed text-muted-foreground">
                账号登录与云端同步由嘉立创 EDA 客户端管理，MakerMind 直接使用该官方会话。
              </p>
            </div>
          ) : null}

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              className="pl-8"
              placeholder="搜索工程名称、团队或文件夹"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border border-border">
            {loading ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">正在读取嘉立创工作区工程…</p>
            ) : null}
            {!loading && list && projects.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs leading-relaxed text-muted-foreground">
                {list.projects.length === 0
                  ? '当前工作区没有可列出的工程。请先在嘉立创 EDA 中登录或创建工程，然后刷新列表。'
                  : `没有匹配“${query.trim()}”的工程。`}
              </p>
            ) : null}
            {!loading && projects.length > 0 ? (
              <div className="grid gap-1 p-1">
                {projects.map((project) => {
                  const opening = busy === project.uuid
                  return (
                    <button
                      key={project.uuid}
                      type="button"
                      disabled={Boolean(busy)}
                      className="w-full rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent disabled:opacity-60"
                      onClick={() => void openProject(project)}
                    >
                      <div className="flex items-center gap-2">
                        <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {project.name || project.uuid.slice(0, 8)}
                        </span>
                        {opening ? (
                          <span className="text-2xs text-muted-foreground">正在打开…</span>
                        ) : null}
                      </div>
                      <div className="mt-1 truncate pl-5 text-2xs text-muted-foreground">
                        {[project.teamName, shortFolder(project.folderPath)].filter(Boolean).join(' · ') || '个人工程'}
                        {project.lastModifiedAt ? ` · ${project.lastModifiedAt}` : ''}
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>

          {list && !list.account?.loggedIn ? (
            <DialogWarning>
              嘉立创 EDA 当前没有可用登录账号。请先在客户端登录，个人工程才会出现在工作区列表中。
            </DialogWarning>
          ) : null}
          {notice ? <p className="text-xs leading-relaxed text-muted-foreground">{notice}</p> : null}
          {error ? <DialogError>{error}</DialogError> : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={Boolean(busy) || loading}
            onClick={() => void launch()}
          >
            登录嘉立创账号
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || loading}
            onClick={() => void chooseLocalFile()}
          >
            {busy === 'local' ? '正在选择…' : '从本地文件选择'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || loading}
            onClick={() => void load()}
          >
            <RefreshCw className={loading ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新列表
          </Button>
          <DialogCancel disabled={Boolean(busy)}>关闭</DialogCancel>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

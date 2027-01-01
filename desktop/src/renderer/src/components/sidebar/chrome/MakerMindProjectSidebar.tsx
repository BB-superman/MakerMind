import {usePreferences} from '@/lib/mm-preferences'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDeleteOrcaChat } from '@/lib/agent-session/chat-deletion/orca-chat-delete'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import type React from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  ListChecks,
  PanelLeftClose,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import {useNavigation,navigate} from '@/components/app-rail/mm-navigation'
import {MakerMindPanel} from '@/components/app-rail/MakerMindPanel'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { MakerMindCreateEdaProjectDialog } from '@/components/onboarding/landing/MakerMindCreateEdaProjectDialog'
import {
  MakerMindProjectPickerDialog,
  type ProjectLibraryImportResult
} from '@/components/onboarding/landing/MakerMindProjectPickerDialog'
import { useSidebarResize } from '@/hooks/useSidebarResize'
import { setSidebarLiveWidth } from './sidebar-live-width'
import { SidebarResizeSeam } from './SidebarResizeSeam'
import { appStoreActions } from '@/store/actions'
import { bindMakerMindProject, type MakerMindOpenProjectResult } from '@/lib/makermind-open-project'
import type { MakerMindDesignStructure } from '@/lib/makermind-design'
import { MakerMindDesignTree } from './MakerMindDesignTree'
import {
  activeMakerMindChatScope,
  referenceFromBoard,
  referenceFromDocument,
  toggleMakerMindReference
} from '@/lib/makermind-chat-references'

type EdaStatus = {
  windows: string[]
  selected: string
  running: boolean
  exe?: string
  version?: string
  labels?: Record<string, string>
  project?: string
  uuid?: string
  path?: string
  account?: { loggedIn: boolean; displayName: string; avatar?: string }
  fault: string
}

type LibraryProject = {
  workspacePath?: string
  id: string
  source: 'workspace' | 'local'
  edaProjectUuid: string
  localPath?: string
  name: string
  alias?: string
  teamName?: string
  folderPath?: string
  lastModifiedAt?: string
  pinned: boolean
  addedAt: number
  lastOpenedAt: number
  draft?: boolean
}

type LibraryPayload = {
  projects: LibraryProject[]
  currentUuid?: string
  currentPath?: string
}

type FilterId = 'all' | 'recent' | 'pinned' | 'online' | 'draft' | 'local'
type BatchAction = 'pin' | 'unpin' | 'remove'

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'recent', label: '最近' },
  { id: 'pinned', label: '固定' },
  { id: 'online', label: '在线' },
  { id: 'draft', label: '草稿' },
  { id: 'local', label: '本地' }
]

function getConnectionLabel(status: EdaStatus | null, loading: boolean): string {
  if (loading) return '正在检查嘉立创 EDA…'
  if (!status) return '本地连接服务不可用'
  if (status.fault) return status.fault
  if (status.selected) return '已连接'
  if (status.windows.length > 1) return '检测到多个窗口'
  if (status.windows.length === 1) return '正在连接 EDA 窗口'
  if (status.running) return '客户端已运行，尚未打开工程'
  return status.exe ? '嘉立创 EDA 未启动' : '未检测到嘉立创 EDA'
}

function normalizedPath(value: string | undefined): string {
  return (value || '').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
}

type ProjectRow = {dir:boolean;name:string}

const fileLabels = new Map(Object.entries({
  'Dew.step':'整机装配图（可旋转）', 'Dew.png':'整机外观', 'Rear.png':'背面外观',
  'Inside.png':'内部结构', 'ink.png':'电子纸画面', 'Fascia.stl':'前框',
  'Hood.stl':'后罩', 'Retainer.stl':'固定环', 'Tray.stl':'底座',
  'model.py':'生成外壳模型', 'check.json':'装配检查结果',
  'firmware.bin':'主程序', 'bootloader.bin':'启动程序', 'partitions.bin':'分区表',
  'firmware.elf':'调试程序', 'platformio.ini':'编译配置', 'build.log':'编译记录',
  'simulator.py':'交互仿真程序', 'main.cpp':'主程序源码', 'fonts.h':'显示字体'
}))

function projectGroup(section:string, row:ProjectRow) {
  const {name,dir}=row
  if(section==='文档' && /^PCB仿真-/.test(name)) return dir?'PCB 仿真报告':name.endsWith('.md')?'PCB 仿真报告':'仿真数据'
  if(section==='文档' && /^PCB渲染-/.test(name)) return '电路板效果图'
  if(section==='固件' && dir && name==='src') return '程序源码与配置'
  if(dir) return ''
  if(section==='机械'){
    if(/\.(step|stp|glb|gltf)$/i.test(name)) return '查看三维模型'
    if(/\.(stl|3mf)$/i.test(name)) return '3D 打印零件'
    if(/check|audit|检查/i.test(name)) return '装配检查'
    if(/\.(py|scad|fcstd)$/i.test(name)) return '建模源文件'
  }
  if(section==='固件'){
    if(/\.bin$/i.test(name)) return '固件烧录文件'
    if(/仿真|simulator|\.(png|jpg)$/i.test(name)) return '交互仿真与截图'
    if(/\.(elf|log|map)$/i.test(name)) return '编译与调试记录'
    if(/\.(ini|cpp|h|c|ino)$/i.test(name)) return '程序源码与配置'
  }
  if(/\.(png|jpe?g|webp|svg)$/i.test(name)) return '图片预览'
  if(/^主对话/.test(name)) return '对话记录'
  if(/^工程审查/.test(name)) return '工程审查'
  if(/\.(md|pdf|docx?)$/i.test(name)) return '设计说明与报告'
  if(/\.(json|csv|log)$/i.test(name)) return '工程数据'
  return '其他文件'
}

function FileCategory({title,children}:{title:string;children:React.ReactNode}){
  const [open,setOpen]=useState(false)
  return <>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}
      className="flex min-h-7 w-full items-center gap-1.5 rounded px-1 hover:bg-accent">
      {open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
      <FolderOpen className="size-3.5 shrink-0 text-muted-foreground"/>
      <span className="truncate">{title}</span>
    </button>
    {open && <div className="ml-2 border-l border-sidebar-border pl-1">{children}</div>}
  </>
}

function ProjectBranch({id,segments,children,label}:{id:string;segments:string[];children?:React.ReactNode;label?:string}) {
  const [open,setOpen]=useState(!!children)
  const {filenames}=usePreferences()
  const [rows,setRows]=useState<ProjectRow[]>([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const name=label ?? segments[segments.length-1]
  const groups=new Map<string,ProjectRow[]>()
  for(const row of rows){
    if(row.name.endsWith('.tmp')) continue
    const category=projectGroup(segments[0],row)
    if(!groups.has(category)) groups.set(category,[])
    groups.get(category)!.push(row)
  }
  const priority=['','查看三维模型','图片预览','3D 打印零件','装配检查','建模源文件','设计说明与报告','交互仿真与截图']
  const order=(key:string)=>priority.includes(key)?priority.indexOf(key):priority.length
  const categories=Array.from(groups).sort(([a],[b])=>order(a)-order(b))
  function renderRow(row:ProjectRow){
    if(row.dir){
      const alias=segments[0]==='固件' && row.name==='src'?'源代码':undefined
      return <ProjectBranch key={row.name} id={id} segments={[...segments,row.name]} label={alias}/>
    }
    const alias=filenames==='original'?undefined:fileLabels.get(row.name)
    return <button type="button" key={row.name} title={row.name} onClick={()=>view(row.name)}
      className="block min-h-7 w-full truncate rounded px-2 text-left hover:bg-accent">
      {alias ?? row.name}
      {alias && filenames==='both' && <span className="ml-1 text-[10px] text-muted-foreground">{row.name}</span>}
    </button>
  }
  const toggle=async()=>{
    setOpen(!open)
    if(open||children)return
    setError('')
    setBusy(true)
    try{
      setRows(await window.makerMind?.('project-folder',{id,action:'list',segments}) ?? [])
    }catch(e){setError(String(e))}
    finally{setBusy(false)}
  }
  function view(file:string){
    updateMakerMindWorkbenchLayout({designOpen:true})
    window.dispatchEvent(new CustomEvent('mm:file',{detail:{id,segments:[...segments,file]}}))
  }
  return <>
    <div className="group/branch flex items-center rounded hover:bg-accent">
      <button type="button" aria-expanded={open} onClick={()=>void toggle()}
        className="flex min-h-7 min-w-0 flex-1 items-center gap-1.5 px-1">
        {open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
        <FolderOpen className="size-3.5 shrink-0 text-muted-foreground"/>
        <span className="truncate">{name}</span>
      </button>
      {segments.length===1 && <button type="button" title={'打开'+name+'文件夹'}
        className="mr-1 opacity-0 group-hover/branch:opacity-100 focus:opacity-100"
        onClick={()=>void window.makerMind?.('project-folder',{id,section:name}).catch(e=>setError(String(e)))}>
        <FolderOpen size={13}/>
      </button>}
    </div>
    {error && <p className="break-words text-destructive">{error}</p>}
    <div hidden={!open} className="ml-2 border-l border-sidebar-border pl-1">
      {children ?? (busy ? '正在读取…' : groups.size ? categories.map(([title,items])=>
        !title || (groups.size===1 && segments.length>1) ? items.map(renderRow) :
        <FileCategory title={title} key={title}>{items.map(renderRow)}</FileCategory>
      ):<span className="pl-2 text-muted-foreground">空文件夹</span>)}
    </div>
  </>
}

function shortFolder(value: string | undefined): string {
  return (value || '')
    .split(' / ')
    .map((part) => part.split(/[\\/]/).filter(Boolean).pop() || '')
    .filter(Boolean)
    .join(' / ')
}

export function MakerMindProjectSidebar(): React.JSX.Element {
  const deleteChat = useDeleteOrcaChat()
  const removeMainChat = async (entry: LibraryProject) => {
    try {
      const record = await window.makerMind?.('project-chat', {action:'get',path:entry.workspacePath})
      if (!record?.main) {
        setError('此工程还没有主对话')
        return
      }
      if (await deleteChat({hostId:LOCAL_EXECUTION_HOST_ID, sessionId:record.main.sessionId})) {
        setError('')
        await refresh()
      }
    } catch (cause) {
      setError(String(cause))
    }
  }
  const sidebarWidth = useAppStoreKey('sidebarWidth')
  const sidebarOpen = useAppStoreKey('sidebarOpen')
  const { onResizeStart, containerRef } = useSidebarResize<HTMLDivElement>({
    isOpen: sidebarOpen,
    width: sidebarWidth,
    minWidth: 260,
    maxWidth: 500,
    deltaSign: 1,
    setWidth: appStoreActions.setSidebarWidth,
    onDraftWidthChange: setSidebarLiveWidth
  })
  const [status, setStatus] = useState<EdaStatus | null>(null)
  const [library, setLibrary] = useState<LibraryProject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const nav=useNavigation()
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  useEffect(()=>{
    if(!nav.action)return
    if(nav.action==='create')setCreateOpen(true)
    else if(nav.action==='scan')void window.makerMind?.('import-local-projects',{mode:'folder'}).then(result=>{if(result&&!result.cancelled)importResult(result)}).catch(e=>setError(String(e)))
    else setImportOpen(true)
    navigate()
  },[nav.action])
  const [connectionExpanded, setConnectionExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterId>('all')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [busyId, setBusyId] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)
  const [docBusyId, setDocBusyId] = useState('')
  const [structureBusy, setStructureBusy] = useState(false)
  const [structure, setStructure] = useState<MakerMindDesignStructure | null>(null)
  const bindingQueue = useRef(Promise.resolve())
  const refreshId = useRef(0)

  const applyLibrary = useCallback((payload: LibraryPayload | undefined): void => {
    if (Array.isArray(payload?.projects)) setLibrary(payload.projects)
  }, [])

  const structureRequest = useRef(0)
  const refreshStructure = useCallback(async (attempts = 4, fresh = false): Promise<boolean> => {
    if (!window.makerMind) return false
    const request = ++structureRequest.current
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const next = (await window.makerMind(
          'design-structure',
          fresh ? { fresh: true } : undefined
        )) as MakerMindDesignStructure
        if (request !== structureRequest.current) return false
        if (next?.project) {
          setStructure(next)
          return true
        }
      } catch {
        // The CLI bridge can still be waking up immediately after a project swap.
      }
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => window.setTimeout(resolve, 800 * (attempt + 1)))
      }
    }
    return false
  }, [])

  const refresh = useCallback(
    async (force = false): Promise<void> => {
      const request = ++refreshId.current
      if (!window.makerMind) {
        setStatus(null)
        setLoading(false)
        return
      }
      try {
        if (force) {
          await window.makerMind('refresh')
          await window.makerMind('refresh-project-library')
        }
        const [nextStatus, nextLibrary] = (await Promise.all([
          window.makerMind('status'),
          window.makerMind('project-library')
        ])) as [EdaStatus, LibraryPayload]
        if (request !== refreshId.current) return
        setStatus(nextStatus)
        applyLibrary(nextLibrary)
        if (!nextStatus.selected) setStructure(null)
        setError('')
      } catch (cause) {
        if (request !== refreshId.current) return
        setError(String(cause).replace(/^.*Error: /, ''))
      } finally {
        if (request === refreshId.current) setLoading(false)
      }
    },
    [applyLibrary]
  )

  useEffect(() => {
    void refresh(false)
    const opened = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.library) {
        applyLibrary(detail.library)
        setQuery('')
        setFilter('all')
      }
      void refresh(false)
    }
    window.addEventListener('makermind-project-ready', opened)
    return () => {
      refreshId.current++
      window.removeEventListener('makermind-project-ready', opened)
    }
  }, [refresh, applyLibrary])

  useEffect(() => {
    structureRequest.current++
    setStructure(null)
    if (status?.selected) void refreshStructure()
  }, [refreshStructure, status?.selected, status?.uuid, status?.path])

  useEffect(
    () =>
      window.makerMindOn?.('mm:wish-progress', (payload: { scope?: string; stage?: string }) => {
        if (payload.scope && payload.scope !== activeMakerMindChatScope()) return
        if (payload?.stage === 'generated') {
          void refresh(false)
          void refreshStructure()
        }
      }) || (() => {}),
    [refresh, refreshStructure]
  )
  useEffect(
    () =>
      window.makerMindOn?.('mm:account-updated', (payload: { loggedIn?: boolean; workspaceSynced?: boolean }) => {
        if (payload?.loggedIn || payload?.workspaceSynced) void refresh(false)
      }) || (() => {}),
    [refresh]
  )

  useEffect(() => window.makerMindOn?.('mm:schematic-changed', () => {
    void refresh(false)
    void refreshStructure()
  }), [refresh, refreshStructure])

  const currentId = useMemo(() => {
    if (!status) return ''
    const byUuid = status.uuid
      ? library.find((entry) => entry.edaProjectUuid === status.uuid)
      : undefined
    if (byUuid) return byUuid.id
    if (status.path) {
      const currentPath = normalizedPath(status.path)
      return (
        library.find((entry) => entry.localPath && normalizedPath(entry.localPath) === currentPath)
          ?.id || ''
      )
    }
    return ''
  }, [library, status])

  const visibleProjects = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = library.filter((entry) => {
      if (filter === 'pinned' && !entry.pinned) return false
      if (filter === 'local' && entry.source !== 'local') return false
      if (filter === 'online' && entry.source !== 'workspace') return false
      if (filter === 'draft' && !entry.draft) return false
      if (filter === 'recent' && !entry.lastOpenedAt) return false
      if (!needle) return true
      return [entry.alias, entry.name, entry.teamName, entry.folderPath, entry.localPath]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
    return filtered.sort(
      (left, right) =>
        Number(right.id === currentId) - Number(left.id === currentId) ||
        Number(right.pinned) - Number(left.pinned) ||
        Math.max(right.lastOpenedAt || 0, right.addedAt || 0) -
          Math.max(left.lastOpenedAt || 0, left.addedAt || 0) ||
        left.name.localeCompare(right.name)
    )
  }, [currentId, filter, library, query])

  const importResult = useCallback(
    (result: ProjectLibraryImportResult): void => {
      applyLibrary(result.library as LibraryPayload)
      void refresh(false)
    },
    [applyLibrary, refresh]
  )

  const openEntry = async (entry: LibraryProject): Promise<void> => {
    if (!window.makerMind || busyId || batchBusy) return
    setBusyId(entry.id)
    setError('')
    try {
      const result = (await window.makerMind('open-library-project', {
        id: entry.id
      })) as MakerMindOpenProjectResult & { library?: LibraryPayload }
      applyLibrary(result.library)
      await refresh(false)
      bindingQueue.current = bindingQueue.current
        .then(() => bindMakerMindProject(result))
        .then(() => refresh(false))
        .catch((cause: unknown) => {
          setError(`工程已打开，但聊天工作区绑定失败：${String(cause).replace(/^.*Error: /, '')}`)
        }) as Promise<void>
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusyId('')
    }
  }

  const openDesignDocument = async (uuid: string): Promise<void> => {
    if (!window.makerMind || docBusyId) return
    const target = structure?.boards.flatMap((board) => {
      const page = board.schematic?.pages.find((item) => item.id === uuid)
      if (page) return [{ id: page.id, name: page.name, type: 1 }]
      if (board.pcb?.id === uuid) return [{ id: board.pcb.id, name: board.pcb.name, type: 3 }]
      return []
    })?.[0]
    const message = `正在切换到 ${target?.name || '目标图页'}…`
    const report = (state: string, progress: number, detail = message): void => {
      window.dispatchEvent(
        new CustomEvent('makermind-design-busy', {
          detail: {
            state,
            progress,
            message: detail,
            id: uuid,
            name: target?.name || '图页',
            type: target?.type
          }
        })
      )
    }
    setDocBusyId(uuid)
    setError('')
    report('switching', 20)
    try {
      await window.makerMind('open-eda-document', { uuid })
      updateMakerMindWorkbenchLayout({ designOpen: true })
      window.dispatchEvent(new Event('mm:workspace'))
      report('switching', 75, '图纸已读取，正在更新工程结构…')
      await Promise.all([refresh(false), refreshStructure()])
      report('done', 100, '图页已就绪')
    } catch (cause) {
      const message = String(cause).replace(/^.*Error: /, '')
      report('failed', 100, message)
      setError(message)
    } finally {
      setDocBusyId('')
    }
  }

  const addDesignTreeReference = (
    target:
      | { kind: 'board'; boardId: string; name: string }
      | {
          kind: 'document'
          boardId: string
          documentId: string
          documentType: 'schematic' | 'pcb'
          name: string
        }
  ): void => {
    if (!structure?.project) return
    const scope = activeMakerMindChatScope()
    if (!scope) {
      setError('请先打开 MakerMind 对话输入框，再添加工程引用')
      return
    }
    const reference =
      target.kind === 'board'
        ? referenceFromBoard(structure, target.boardId, target.name)
        : referenceFromDocument(
            structure,
            target.boardId,
            target.documentId,
            target.name,
            target.documentType
          )
    const result = toggleMakerMindReference(scope, reference)
    if (result === 'limit') setError('最多同时引用 12 个工程对象，请先移除一个标签')
    else if (result === 'unavailable') setError('请先打开 MakerMind 对话输入框')
    else setError('')
  }

  const updateEntryPin = async (entry: LibraryProject): Promise<void> => {
    if (!window.makerMind || batchBusy) return
    setBatchBusy(true)
    setError('')
    try {
      const result = (await window.makerMind('batch-project-action', {
        ids: [entry.id],
        action: entry.pinned ? 'unpin' : 'pin'
      })) as { library: LibraryPayload }
      applyLibrary(result.library)
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBatchBusy(false)
    }
  }

  const removeEntry = async (entry: LibraryProject): Promise<void> => {
    if (
      !window.makerMind ||
      batchBusy ||
      !window.confirm(`从 MakerMind 工程库移除“${entry.alias || entry.name}”？不会删除嘉立创工程。`)
    ) {
      return
    }
    setBatchBusy(true)
    setError('')
    try {
      const result = (await window.makerMind('batch-project-action', {
        ids: [entry.id],
        action: 'remove'
      })) as { library: LibraryPayload }
      applyLibrary(result.library)
      setSelectedIds((current) => {
        const next = new Set(current)
        next.delete(entry.id)
        return next
      })
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBatchBusy(false)
    }
  }

  const runBatch = async (action: BatchAction): Promise<void> => {
    if (!window.makerMind || selectedIds.size === 0 || batchBusy) return
    if (
      action === 'remove' &&
      !window.confirm(`从 MakerMind 工程库移除所选 ${selectedIds.size} 个工程？不会删除原工程。`)
    ) {
      return
    }
    setBatchBusy(true)
    setError('')
    try {
      const result = (await window.makerMind('batch-project-action', {
        ids: [...selectedIds],
        action
      })) as { library: LibraryPayload }
      applyLibrary(result.library)
      if (action === 'remove') {
        setSelectedIds(new Set())
        setSelectionMode(false)
      }
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBatchBusy(false)
    }
  }

  const openSelected = async (): Promise<void> => {
    if (!window.makerMind || selectedIds.size === 0 || batchBusy) return
    const chosen = library.filter((entry) => selectedIds.has(entry.id))
    setBatchBusy(true)
    setError('')
    const failures: string[] = []
    for (const entry of chosen) {
      try {
        const result = (await window.makerMind('open-library-project', {
          id: entry.id
        })) as MakerMindOpenProjectResult & { library?: LibraryPayload }
        await bindMakerMindProject(result)
        applyLibrary(result.library)
      } catch (cause) {
        failures.push(`${entry.alias || entry.name}：${String(cause).replace(/^.*Error: /, '')}`)
      }
    }
    await Promise.all([refresh(false), refreshStructure(2)])
    setBatchBusy(false)
    if (failures.length) setError(failures.join('；'))
  }

  const toggleSelection = (id: string): void => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = (): void => {
    setSelectedIds((current) => {
      if (current.size === visibleProjects.length) return new Set()
      return new Set(visibleProjects.map((entry) => entry.id))
    })
  }

  const connectionLabel = getConnectionLabel(status, loading)
  const connected = Boolean(status?.selected)
  const manualRefresh = async (): Promise<void> => {
    if (structureBusy) return
    setStructureBusy(true)
    setError('')
    try {
      await refresh(true)
      await refreshStructure(1, true)
    } finally {
      setStructureBusy(false)
    }
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex h-full min-h-0 shrink-0',
        !sidebarOpen && 'pointer-events-none overflow-hidden opacity-0'
      )}
      style={{ width: sidebarOpen ? sidebarWidth : 0 }}
    >
      {nav.page && sidebarOpen && <MakerMindPanel key={nav.page} page={nav.page}/>}
      <section style={nav.page?{display:'none'}:undefined} className="flex h-full min-h-0 w-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <header className="flex h-10 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
          <h2 className="text-xs font-semibold">嘉立创工程</h2>
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="刷新连接状态和工程库"
              title="刷新连接状态和工程库"
              disabled={loading || batchBusy || structureBusy}
              onClick={() => void manualRefresh()}
            >
              <RefreshCw className={cn('size-3.5', (loading || batchBusy || structureBusy) && 'animate-spin')} />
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

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="border-b border-sidebar-border px-3 py-2">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left hover:bg-accent/40"
              aria-expanded={connectionExpanded}
              onClick={() => setConnectionExpanded((current) => !current)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  connected ? 'bg-status-success' : 'bg-muted-foreground/50'
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">{connectionLabel}</span>
                <span className="mt-0.5 block truncate text-2xs text-muted-foreground">
                  {[
                    status?.version ? `专业版 ${status.version}` : status?.exe,
                    status?.account?.loggedIn ? status.account.displayName || '已登录' : ''
                  ]
                    .filter(Boolean)
                    .join(' · ') || '通过官方 CLI 检测本地客户端'}
                </span>
              </span>
              {connectionExpanded ? (
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              )}
            </button>

            {connectionExpanded ? (
              <div className="mt-2 grid gap-1.5 rounded-md border border-sidebar-border p-2 text-2xs text-muted-foreground">
                <div className="break-all">{status?.exe || '未检测到客户端程序'}</div>
                {status?.account ? (
                  <div>
                    {status.account.loggedIn
                      ? `嘉立创账号：${status.account.displayName || '已登录'}`
                      : '嘉立创账号未登录'}
                  </div>
                ) : null}
                {status && status.windows.length > 0 ? (
                  <div className="grid gap-1">
                    <div className="font-medium text-sidebar-foreground">编辑器窗口</div>
                    {status.windows.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={cn(
                          'truncate rounded px-1.5 py-1 text-left',
                          status.selected === id
                            ? 'bg-accent text-sidebar-foreground'
                            : 'hover:bg-accent/50'
                        )}
                        onClick={() => {
                          if (!window.makerMind) return
                          setBatchBusy(true)
                          setError('')
                          void window
                            .makerMind('select', { id })
                            .then(() => refresh(false))
                            .catch((cause: unknown) =>
                              setError(String(cause).replace(/^.*Error: /, ''))
                            )
                            .finally(() => setBatchBusy(false))
                        }}
                      >
                        {status.labels?.[id] || id}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="grid gap-2 px-3 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                className="h-8 pl-7 text-xs"
                placeholder="搜索工程或文件夹"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={cn(
                    'rounded px-1.5 py-0.5 text-2xs transition-colors',
                    filter === item.id
                      ? 'bg-accent text-sidebar-foreground'
                      : 'text-muted-foreground hover:bg-accent/40'
                  )}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <p
              role="alert"
              className="mx-3 mt-2 rounded-md border border-destructive/30 px-2 py-1.5 text-2xs text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="mt-2 grid gap-1 px-2 pb-3">
            {selectionMode ? (
              <div className="sticky top-0 z-10 -mx-2 grid gap-1.5 border-y border-sidebar-border bg-sidebar px-3 py-2 shadow-sm">
                <div className="flex items-center justify-between text-2xs">
                  <span className="text-muted-foreground">已选 {selectedIds.size} 项</span>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-sidebar-foreground"
                    onClick={() => {
                      setSelectionMode(false)
                      setSelectedIds(new Set())
                    }}
                  >
                    退出管理
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="xs" variant="ghost" onClick={toggleSelectAll}>
                    {selectedIds.size === visibleProjects.length && visibleProjects.length > 0
                      ? '取消全选'
                      : '全选'}
                  </Button>
                  <Button type="button" size="xs" variant="ghost" disabled={selectedIds.size === 0 || batchBusy} onClick={() => void openSelected()}>
                    <FolderOpen className="size-3" />打开
                  </Button>
                  <Button type="button" size="xs" variant="ghost" disabled={selectedIds.size === 0 || batchBusy} onClick={() => void runBatch('pin')}>
                    <Pin className="size-3" />固定
                  </Button>
                  <Button type="button" size="xs" variant="ghost" disabled={selectedIds.size === 0 || batchBusy} onClick={() => void runBatch('unpin')}>
                    <PinOff className="size-3" />取消固定
                  </Button>
                  <Button type="button" size="xs" variant="ghost" className="text-destructive" disabled={selectedIds.size === 0 || batchBusy} onClick={() => void runBatch('remove')}>
                    <Trash2 className="size-3" />移除
                  </Button>
                </div>
              </div>
            ) : (
              <div className="sticky top-0 z-10 -mx-2 flex h-8 items-center justify-between border-y border-sidebar-border bg-sidebar px-3 text-2xs">
                <span className="text-muted-foreground">
                  {filter === 'all' && !query ? '我的工程' : '筛选结果'}
                  <span className="ml-1.5 tabular-nums">{visibleProjects.length}</span>
                </span>
                <div className="flex items-center gap-1">
                  <details className="relative">
                    <summary className="flex cursor-pointer list-none items-center gap-1 rounded px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-sidebar-foreground [&::-webkit-details-marker]:hidden">
                      <Plus className="size-3" />添加
                    </summary>
                    <div className="absolute right-0 top-7 z-30 w-56 rounded-md border border-sidebar-border bg-popover p-1 text-xs text-popover-foreground shadow-lg">
                      <button type="button" disabled={!status?.exe || batchBusy} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setCreateOpen(true) }}>
                        <Plus className="size-3.5" />新建嘉立创工程
                      </button>
                      <button type="button" disabled={!status?.exe || batchBusy} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setImportOpen(true) }}>
                        <FolderOpen className="size-3.5" />打开嘉立创工程
                      </button>
                      <button type="button" disabled={batchBusy} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); navigate(undefined, 'scan') }}>
                        <FolderOpen className="size-3.5" />扫描本地文件夹
                      </button>
                    </div>
                  </details>
                  <button
                    type="button"
                    disabled={library.length === 0}
                    className="flex items-center gap-1 rounded px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-sidebar-foreground disabled:opacity-40"
                    onClick={() => {
                      setSelectionMode(true)
                      setSelectedIds(new Set())
                    }}
                  >
                    <ListChecks className="size-3" />管理
                  </button>
                </div>
              </div>
            )}

            {visibleProjects.map((entry) => {
              const current = entry.id === currentId
              const selected = selectedIds.has(entry.id)
              const opening = busyId === entry.id
              const meta = [
                entry.draft
                  ? '空白草稿 · 尚未生成'
                  : entry.source === 'local'
                    ? '本地工程'
                    : '在线工程',
                shortFolder(entry.folderPath)
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <Fragment key={entry.id}>
                  <div
                    className={cn(
                      'group flex items-start gap-1 rounded-md border px-1.5 py-1.5 transition-colors',
                      current
                        ? 'border-foreground/30 bg-accent/55'
                        : 'border-transparent hover:border-sidebar-border hover:bg-accent/35'
                    )}
                  >
                    {selectionMode ? (
                      <button
                        type="button"
                        aria-label={selected ? '取消选择工程' : '选择工程'}
                        className={cn(
                          'mt-0.5 grid size-4 shrink-0 place-items-center rounded border',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-sidebar-border'
                        )}
                        onClick={() => toggleSelection(entry.id)}
                      >
                        {selected ? <Check className="size-3" /> : null}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={batchBusy || Boolean(busyId)}
                      className="min-w-0 flex-1 text-left disabled:opacity-60"
                      onClick={() => void openEntry(entry)}
                    >
                      <div className="flex items-center gap-1.5">
                        {current ? (
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-status-success"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate text-xs font-medium">
                          {entry.alias || entry.name}
                        </span>
                        {entry.pinned ? (
                          <Pin className="size-3 shrink-0 text-muted-foreground" />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-2xs text-muted-foreground">
                        <span className="truncate">{meta || '已导入'}</span>
                      </div>
                      <div className="mt-0.5 text-2xs text-muted-foreground">
                        {opening
                          ? '正在打开…'
                          : entry.draft
                            ? current
                              ? '当前草稿 · 在聊天中许愿'
                              : '点击打开草稿'
                            : current
                              ? '当前工程'
                              : '点击打开'}
                      </div>
                    </button>
                    {!selectionMode ? (
                      <div className="flex shrink-0 items-center">
                        {selectionMode === false && entry.workspacePath && current && (
                          <button type="button" title="删除主对话" className="rounded px-1 text-2xs hover:bg-accent"
                            onClick={() => void removeMainChat(entry)}>删除主对话</button>
                        )}
                        <button
                          type="button"
                          title="打开工程文件夹"
                          aria-label="打开工程文件夹"
                          className="grid size-6 place-items-center rounded hover:bg-accent"
                          onClick={() => void window.makerMind?.('project-folder', {id:entry.id}).catch(e => setError(String(e)))}
                        >
                          <FolderOpen className="size-3" />
                        </button>
                        <button
                          type="button"
                          title={entry.pinned ? '取消固定' : '固定到顶部'}
                          aria-label={entry.pinned ? '取消固定' : '固定到顶部'}
                          className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-sidebar-foreground"
                          disabled={batchBusy}
                          onClick={() => void updateEntryPin(entry)}
                        >
                          {entry.pinned ? (
                            <PinOff className="size-3" />
                          ) : (
                            <Pin className="size-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          title="从工程库移除"
                          aria-label="从工程库移除"
                          className="grid size-6 place-items-center rounded text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-hover:opacity-100 group-focus-within:opacity-100"
                          disabled={batchBusy}
                          onClick={() => void removeEntry(entry)}
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                  {current && !selectionMode && (
                    <div className="ml-3 border-l border-sidebar-border pl-2 text-xs">
                      {['文档','设计','机械','固件'].map(section=>(
                        <ProjectBranch key={entry.id+section} id={entry.id} segments={[section]}>
                          {section==='设计' && structure?.project ? (
                            <MakerMindDesignTree boards={structure.boards} currentDocument={structure.currentDocument}
                              busyId={docBusyId} onOpen={uuid=>void openDesignDocument(uuid)}
                              onReference={addDesignTreeReference}/>
                          ) : undefined}
                        </ProjectBranch>
                      ))}
                    </div>
                  )}
                </Fragment>
              )
            })}

            {!loading && visibleProjects.length === 0 ? (
              <div className="mx-1 mt-2 rounded-md border border-dashed border-sidebar-border px-3 py-6 text-center">
                <div className="text-xs font-medium">
                  {library.length === 0 ? '还没有导入工程' : '没有符合条件的工程'}
                </div>
                <p className="mt-1 text-2xs leading-relaxed text-muted-foreground">
                  {library.length === 0
                    ? '可以从嘉立创工作区一次导入多个工程，也可以扫描本地工程文件。'
                    : '调整搜索关键字或筛选条件。'}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <MakerMindCreateEdaProjectDialog
          open={createOpen}
          onOpenChange={(open) => {
            setCreateOpen(open)
            if (!open) void refresh()
          }}
        />
        <MakerMindProjectPickerDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          mode="import"
          onImported={importResult}
        />
      </section>
      {sidebarOpen ? (
        <SidebarResizeSeam drawerCoversSeam={false} onResizeStart={onResizeStart} />
      ) : null}
    </div>
  )
}

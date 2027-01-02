import { leaveMakerMindProject } from '@/lib/makermind-open-project'
import { DesignModelPicker, useDesignLaunch } from '@/components/agent/DesignModelPicker'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CircuitBoard,
  FolderOpen,
  Flag,
  Cpu,
  Trophy,
  Check,
  ChevronRight,
  ScanSearch,
  Plus
} from 'lucide-react'
import { QuickAgentPicker } from '@/components/agent/QuickAgentPicker'
import {
  LANDING_ACTION_BUTTON_CLASS,
  LandingBrand
} from '@/components/onboarding/landing/landing-layout'
import { Button } from '@/components/ui/button'
import { appStoreActions } from '@/store/actions'
import { bindMakerMindProject } from '@/lib/makermind-open-project'
import {
  selectProjectLayout,
  useMakerMindWorkbenchLayout,
  updateMakerMindWorkbenchLayout as layout
} from '@/lib/makermind-workbench-layout'
import { MakerMindProjectPickerDialog } from '@/components/onboarding/landing/MakerMindProjectPickerDialog'
import { MakerMindCreateEdaProjectDialog } from '@/components/onboarding/landing/MakerMindCreateEdaProjectDialog'
import { productExamples, useProductDraft } from '@/components/onboarding/landing/use-product-draft'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { MakerMindModelsPage, MakerMindEdaPage } from '@/components/settings/general/Connections'
import { navigate } from './mm-navigation'
import './studio.css'

type Project = {
  id: string
  name: string
  alias?: string
  lastOpenedAt: number
  source: string
  workspacePath?: string
  localPath?: string
  edaProjectUuid?: string
}
type Status = {
  project?: string
  selected?: string
  uuid?: string
  path?: string
  queue?: unknown[]
  productTasks?: unknown[]
  changes?: unknown[]
  findings?: number
  models?: { enabled: boolean; id: string; model: string; base: string }[]
}
import { ProductCases } from '../onboarding/landing/ProductCases'

type Section = '首页' | '最近' | '示例教学' | '里程碑' | '模型连接' | '连接 EDA'
const steps = [
  ['提出产品想法', '用一句话描述产品，确认后发送给 AI。', 'chat'],
  ['确认产品需求', '核对供电、尺寸和预算，确认立项并保存计划。', 'chat'],
  ['选择硬件方案', '对照器件清单核实电压、封装和库存。', 'bom'],
  ['查看原理图', '打开原理图，定位传感器并核对供电。', 'components'],
  ['检查 PCB', '切换至 PCB，检查网络和走线。', 'nets'],
  ['设计外壳', '在协同面板核对板框和安装孔。', 'collab'],
  ['准备固件', '核对引脚映射并查看编译结果。', 'collab'],
  ['验证设计', '区分仿真、设计检查与实际测量，未实测的项目保留待验证。', 'review'],
  ['整理交付资料', '查看交付报告，确认尚未满足的发布条件。', 'release']
] as const
const welcomeKey = 'makermind.studio.guide.v1'
const lessonKey = 'makermind.studio.climate.v1'
const HomeActive = createContext(false)
const StudioHeader = createContext<ReactNode>(null)
const journey = [
  ['需求分析','确认产品功能、使用场景与器件成本'],
  ['电路设计','查看原理图、引脚连接和电气检查'],
  ['原理图仿真','核对启动、供电与通信波形'],
  ['PCB 设计','检查板框、器件布局、布线和丝印'],
  ['PCB 仿真','检查供电压降与关键线路'],
  ['固件开发','编译程序并查看运行结果'],
  ['结构设计','检查外壳、开孔与装配间隙'],
  ['综合验证','核对电路、程序和结构的配合'],
  ['整机交付','整理可重开的工程与交付文件']
]
type Milestone = {current?:boolean;index:number;title:string;status:string;revision:number;summary:string}
const stateNames:Record<string,string> = {
  approved:'已确认', skipped:'已跳过', closed:'已交付', review:'待审查', direction:'等待选择', reused:'已沿用', reusable:'可沿用',
  revision:'待更新', paused:'已暂停', exception:'执行异常', draft:'已接受草稿', pending:'待开始'
}
function ProjectJourney({projects}:{projects:Project[]}) {
  const [id,choose] = useState('')
  const [steps,setSteps] = useState<Milestone[]>([])
  const [selected,select] = useState<number>()
  const [notice,setNotice] = useState('')
  const path = (projects.find(p=>p.id===id) ?? projects[0])?.workspacePath
  useEffect(()=>{
    let live=true
    setSteps([])
    select(undefined)
    setNotice(path ? '读取中…' : '打开工程后显示实际进度')
    if(path) void window.makerMind?.('project-chat',{action:'milestones',path}).then(rows=>{
      if(!live)return
      setSteps(rows ?? [])
      setNotice(rows?.length ? '' : '尚无阶段记录')
    }).catch(()=>{if(live)setNotice('无法读取工程主对话')})
    return ()=>{live=false}
  },[path])
  const current=steps.find(step=>step.current)?.index ?? steps.at(-1)?.index ?? 0
  const index=selected ?? current
  const item=steps[index]
  const route=journey.slice()
  if(steps[5]?.title==='结构设计') [route[5],route[6]]=[route[6],route[5]]
  return <div className="ms-journey">
    <header><h3>项目里程碑</h3>
      {!!projects.length && <select aria-label="查看项目进度" value={id || projects[0].id} onChange={e=>choose(e.target.value)}>
        {projects.map(p=><option key={p.id} value={p.id}>{p.alias || p.name}</option>)}
      </select>}
    </header>
    {notice && <p>{notice}</p>}
    <div className="ms-route">{route.map(([title],i)=>{
      const status=steps[i]?.status
      return <button key={title} type="button" aria-pressed={index===i} data-state={status} onClick={()=>select(i)}>
        <strong>{title}</strong><small>{status ? stateNames[status] : '待开始'}</small>
      </button>
    })}</div>
    <article aria-live="polite"><strong>{route[index][0]}{item?.revision ? ' · v'+item.revision : ''}</strong>
      <p>{item?.status==='skipped' ? '本项目已跳过该阶段' : item?.summary || route[index][1]}</p>
    </article>
  </div>
}

export function StudioSurface({ children }: { children: ReactNode }) {
  const active = useContext(HomeActive)
  const content = useContext(StudioHeader)
  return (
    <>
      {content}
      <div hidden={active} inert={active} className="ms-surface">
        {children}
      </div>
    </>
  )
}

export function Studio({ children, settings }: { children: ReactNode; settings: boolean }) {
  const [home, setHome] = useState(true)
  const [section, setSection] = useState<Section>('首页')
  const [draft, setDraft] = useState(false)
  const [picker, pick] = useState<'open' | 'analysis'>()
  const [create, setCreate] = useState(false)
  const [status, setStatus] = useState<Status>({})
  const [projects, setProjects] = useState<Project[]>([])
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [welcome, setWelcome] = useState(() => localStorage.getItem(welcomeKey) ?? '')
  const [lesson, teach] = useState<number>()
  const [chapter, setChapter] = useState(() => Number(localStorage.getItem(lessonKey)) || 0)
  const [verified, verify] = useState(() => localStorage.getItem('mm.verified.model') ?? '')
  const [resume, setResume] = useState(false)
  const [analysis, analyze] = useState(false)
  const { text, setText, choose, transferred } = useProductDraft()
  const input = useRef<HTMLTextAreaElement>(null)
  const workbench = useMakerMindWorkbenchLayout()
  const visible = home && !settings
  function guide(value: string) {
    localStorage.setItem(welcomeKey, value)
    setWelcome(value)
  }
  function go(page: Section = '首页') {
    if (page === '首页') setDraft(false)
    setSection(page)
    setHome(true)
    fail('')
  }
  useEffect(() => {
    const select = (event: Event) => {
      const action = (event as CustomEvent<string>).detail
      if (settings) appStoreActions.closeSettingsPage()
      if (action === '打开嘉立创工程' || action === '分析已有工程') {
        pick(action === '分析已有工程' ? 'analysis' : 'open')
      } else if (action === '新建空白工程') {
        setCreate(true)
      } else {
        appStoreActions.setSidebarOpen(false)
        if (action === '新建设计') {
          go()
          setDraft(true)
        } else if (action === '最近工程') {
          go('最近')
        } else if (action === '模型连接' || action === '连接 EDA' || action === '里程碑') {
          go(action)
        }
      }
    }
    window.addEventListener('mm:project-menu', select)
    return () => window.removeEventListener('mm:project-menu', select)
  }, [settings])
  function enter() {
    setHome(false)
    setResume(true)
    fail('')
  }
  function inspect(tab: string) {
    if (!status.project) {
      fail('请先打开包含图纸的工程，再查看设计。')
      return
    }
    fail('')
    layout({ designOpen: true, inspectorOpen: true, chatOpen: false })
    window.dispatchEvent(new CustomEvent('mm:inspect', { detail: tab }))
  }
  function opened(event?: Event) {
    if (event instanceof CustomEvent && event.detail) selectProjectLayout(event.detail)
    analyze(false)
    enter()
    navigate()
    appStoreActions.setSidebarOpen(window.innerWidth >= 1024)
  }
  useEffect(() => {
    appStoreActions.setSidebarOpen(false)
    const reveal = () => {
      setHome(false)
      setResume(true)
      if (window.innerWidth < 1024) appStoreActions.setSidebarOpen(false)
    }
    window.addEventListener('mm:workspace', reveal)
    window.addEventListener('mm:inspect', reveal)
    return () => {
      window.removeEventListener('mm:workspace', reveal)
      window.removeEventListener('mm:inspect', reveal)
    }
  }, [])
  useEffect(() => {
    let seq = 0
    const refresh = async () => {
      const id = ++seq
      try {
        const [rail, info, library] = await Promise.all([
          window.makerMind?.('rail-status'),
          window.makerMind?.('status'),
          window.makerMind?.('project-library')
        ])
        if (id !== seq) return
        setStatus({ ...info, ...rail })
        setProjects(
          (library?.projects ?? [])
            .filter((p: Project) => p.lastOpenedAt > 0)
            .sort((a: Project, b: Project) => b.lastOpenedAt - a.lastOpenedAt)
        )
      } catch (e) {
        if (id === seq) fail(String(e))
      }
    }
    void refresh()
    const off = window.makerMindOn?.('mm:rail-status-changed', refresh)
    const complete = (event: Event) => {
      if ((event as CustomEvent).detail === 'defined' && lesson === 1) lessonStep(2)
      if ((event as CustomEvent).detail === 'located' && lesson === 3) lessonStep(4)
      guide('done')
      analyze(false)
    }
    const tested = (e: Event) => {
      verify((e as CustomEvent).detail)
      void refresh()
    }
    const show = () => {
      if (settings) appStoreActions.closeSettingsPage()
      appStoreActions.setSidebarOpen(false)
      go('里程碑')
    }
    const back = async () => {
      try {
        if (!await leaveMakerMindProject()) return
      } catch (error) {
        fail(String(error))
        return
      }
      analyze(false)
      navigate()
      selectProjectLayout()
      setStatus({})
      setResume(false)
      if (settings) appStoreActions.closeSettingsPage()
      appStoreActions.setSidebarOpen(false)
      go()
    }
    window.addEventListener('mm:home', back)
    window.addEventListener('mm:models-changed', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('makermind-project-ready', opened)
    window.addEventListener('mm:success', complete)
    window.addEventListener('mm:tested', tested)
    window.addEventListener('mm:guide', show)
    return () => {
      seq++
      window.removeEventListener('mm:home', back)
      off?.()
      window.removeEventListener('mm:models-changed', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('makermind-project-ready', opened)
      window.removeEventListener('mm:success', complete)
      window.removeEventListener('mm:tested', tested)
      window.removeEventListener('mm:guide', show)
    }
  }, [home, section, settings, lesson])
  const models = status.models?.filter((m) => m.enabled) ?? []
  const launch = useDesignLaunch(models)
  const tested = models.some((m) => JSON.stringify([m.id, m.base, m.model]) === verified)
  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(String(e))
    } finally {
      setBusy(false)
    }
  }
  function showChat() {
    layout({ chatOpen: true, designOpen: false })
  }
  function begin() {
    if (!text.trim()) {
      input.current?.focus()
      return
    }
    if (launch.agent === 'pi' && !models.length) {
      setSection('模型连接')
      fail('请先配置并启用一个模型。你的想法已保留，配置后返回首页即可继续。')
      return
    }
    void run(async () => {
      await startThread(null, () => false, text.trim(), launch.agent, 'chat', launch.sessionOptions)
      selectProjectLayout()
      if (lesson === 0) lessonStep(1)
      showChat()
      enter()
      transferred(text)
      analyze(false)
    })
  }
  function lessonStep(i: number) {
    teach(i)
    setChapter(i)
    localStorage.setItem(lessonKey, String(i))
  }
  const current = lesson === undefined ? undefined : steps[lesson]
  const recent = (
    <div className="ms-recent">
      {projects.slice(0, section === '最近' ? projects.length : 3).map((p) => (
        <button
          key={p.id}
          disabled={busy}
          title={p.localPath || p.name}
          onClick={() =>
            void run(async () => {
              const result = await window.makerMind?.('open-library-project', { id: p.id })
              if (!result) throw Error('工程未打开')
              await bindMakerMindProject(result)
              opened()
            })
          }
        >
          <CircuitBoard />
          <strong className="truncate">{p.alias || p.name}</strong>
          <span>
            {p.source === 'local' ? '本地' : '嘉立创'} ·{' '}
            {new Date(p.lastOpenedAt).toLocaleDateString()}
          </span>
        </button>
      ))}
      {!projects.length && <p>还没有最近打开的工程。</p>}
    </div>
  )
  const milestones = [
    { page: '模型连接', title: '连接模型', icon: Cpu, done: tested,
      detail: tested ? '测试通过' : models.length ? '测试已配置的模型' : '添加并测试模型' },
    { page: '连接 EDA', title: '连接嘉立创 EDA', icon: CircuitBoard, done: !!status.selected,
      detail: status.selected ? '已连接' : '选择设计环境' },
    { page: '示例教学', title: '第一次设计', icon: Trophy, done: welcome === 'done',
      detail: welcome === 'done' ? '已达成 · 再次体验' : chapter ? '继续教学 · 第 ' + (chapter + 1) + ' 步' : '体验温湿度计示例' }
  ] as const
  const achieved = milestones.filter(item => item.done).length
  const next = milestones.find(item => !item.done)
  const guideCard = (
    <section className="ms-map" aria-label="入门成就">
      <header>
        <h3>{next ? '从连接到第一次设计' : '入门成就全部达成'}</h3>
        <span>{achieved} / {milestones.length} 已达成</span>
      </header>
      <div className="ms-path">
        {milestones.map(({page, title, icon: Icon, done, detail}) => (
          <button key={page} type="button" data-done={done}
            aria-current={next?.page === page ? 'step' : undefined}
            onClick={() => setSection(page)}>
            <span className="ms-medal"><Icon size={25} />{done && <Check size={16} />}</span>
            <span><strong>{title}</strong>
              <small>{next?.page === page && '下一步 · '}{detail}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <ProjectJourney projects={projects}/>
    </section>
  )
  const landing = (
    <div className="ms-home" data-mm-landing="">
      <main>
        <div className="ms-content">
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {section !== '首页' && (
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={() => setSection('首页')}>
                <ArrowLeft />
                首页
              </Button>
              <h2>{section}</h2>
            </div>
          )}
          {section === '首页' && (
            <>
              <div className="ms-hero">
                <LandingBrand busy={busy} />
                <p>{draft ? '输入产品需求，开始市场调研' : '从一个想法开始设计'}</p>
              </div>
              {draft && lesson === 0 && (
                <div className="ms-strip">
                  第 1 / 9 步 · 编辑下方想法，再点击提交需求。
                  <Button variant="ghost" onClick={() => teach(undefined)}>
                    暂停教学
                  </Button>
                </div>
              )}
              {draft ? (
                <>
                  <div className="ms-prompt">
                    <label htmlFor="product-idea" className="text-xs font-medium">新设计 · 产品需求</label>
                    <textarea
                      id="product-idea"
                      autoFocus
                      aria-label="产品想法"
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing &&
                          e.keyCode !== 229
                        ) {
                          e.preventDefault()
                          if (!e.repeat) begin()
                        }
                      }}
                      ref={input}
                      value={text}
                      disabled={busy}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="例如，做一款带 OLED 屏幕的桌面温湿度计，用 USB 供电…"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <QuickAgentPicker disabled={busy} />
                      <DesignModelPicker
                        launch={launch}
                        disabled={busy}
                        configure={() => setSection('模型连接')}
                      />
                      <span className="flex-1" />
                      <Button disabled={busy} onClick={begin}>
                        提交需求 <ArrowUp />
                      </Button>
                    </div>
                  </div>
                  <div className="flex justify-center gap-3">
                    <Button variant="ghost" onClick={() => setDraft(false)}>
                      <ArrowLeft />
                      返回首页
                    </Button>
                    <Button variant="ghost" onClick={() => setCreate(true)}>
                      新建空白工程
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => setDraft(true)}>
                    <Plus size={14} />
                    新建设计
                  </button>
                  <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => pick('open')}>
                    <FolderOpen size={14} />
                    打开嘉立创工程
                  </button>
                  <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => pick('analysis')}>
                    <ScanSearch size={14} />
                    分析已有工程
                  </button>
                </div>
              )}
              {!draft && projects.length > 0 && (
                <div className="flex items-center justify-between">
                  <h2>继续工作</h2>
                  <Button variant="ghost" onClick={() => go('最近')}>
                    查看全部 →
                  </Button>
                </div>
              )}
            </>
          )}
          {(section === '最近' || (section === '首页' && !draft)) && (
            <>
              {(resume || status.project) && (
                <Button variant="secondary" onClick={enter}>
                  返回工作台 · {status.project || '当前设计'}
                </Button>
              )}
              {(projects.length > 0 || section === '最近') && recent}
              {section === '首页' && (
                <div className="flex justify-center gap-2 text-muted-foreground">
                  <Button variant="ghost" size="sm" onClick={() => go('示例教学')}>
                    <BookOpen />
                    从示例开始
                  </Button>
                  <ProductCases />
                  {!welcome && (
                    <Button variant="ghost" size="sm" onClick={() => go('里程碑')}>
                      <Flag />
                      首次使用
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
          {section === '里程碑' && guideCard}
          {section === '示例教学' && (
            <>
              <h2>桌面温湿度计 · 设计练习</h2>
              <p>
                从一句话开始，按九个章节学习。这里提供教学提示，使用自己的设计，并未加载预制工程。完成阅读不代表通过工程验证。
              </p>
              <Button
                onClick={() => {
                  choose(productExamples.温湿度计)
                  lessonStep(0)
                  go()
                  setDraft(true)
                }}
              >
                从第一步开始
              </Button>
              {chapter > 0 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    lessonStep(chapter)
                    enter()
                  }}
                >
                  继续第 {chapter + 1} 步
                </Button>
              )}
              {steps.map(([title, description], i) => (
                <div key={title}>
                  <strong>
                    {i + 1}　{title}
                  </strong>
                  <p>{description}</p>
                </div>
              ))}
            </>
          )}
          {section === '模型连接' && <MakerMindModelsPage />}
          {section === '连接 EDA' && <MakerMindEdaPage />}
        </div>
      </main>
    </div>
  )
  const hints = (
    <>
      {status.project && (
        <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-xs">
          <strong className="min-w-0 flex-1 truncate">{status.project}</strong>
          {!workbench.designOpen && (
            <Button size="xs" variant="secondary" onClick={() => layout({ designOpen: true })}>
              打开画布
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={() => window.dispatchEvent(new Event('mm:home'))}>
            退出项目
          </Button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {analysis && (
        <div className="ms-strip">
          读图引导 · 选择器件或网络，点击定位查看它在图纸中的位置。
          <Button size="sm" onClick={() => inspect('components')}>
            查看器件
          </Button>
          <Button variant="ghost" size="sm" onClick={() => analyze(false)}>
            收起
          </Button>
        </div>
      )}
      {current && lesson !== undefined && (
        <div className="ms-strip">
          <select
            aria-label="教学章节"
            value={lesson}
            onChange={(e) => lessonStep(Number(e.target.value))}
          >
            {steps.map(([title], i) => (
              <option key={title} value={i}>
                {i + 1} / 9　{title}
              </option>
            ))}
          </select>
          <span className="flex-1">{current[1]}</span>
          <Button
            size="sm"
            onClick={() =>
              current[2] === 'chat'
                ? showChat()
                : inspect(current[2])
            }
          >
            去操作
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              lesson === steps.length - 1
                ? (localStorage.removeItem(lessonKey), setChapter(0), teach(undefined))
                : lessonStep(lesson + 1)
            }
          >
            {lesson === steps.length - 1 ? '结束教学' : '下一步'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => teach(undefined)}>
            暂停
          </Button>
        </div>
      )}
    </>
  )
  return (
    <>
      <HomeActive.Provider value={visible}>
        <StudioHeader.Provider value={settings ? null : visible ? landing : hints}>
          {children}
        </StudioHeader.Provider>
      </HomeActive.Provider>
      <MakerMindProjectPickerDialog
        open={!!picker}
        scanOnOpen={picker === 'open'}
        onOpenChange={(v) => {
          if (!v) pick(undefined)
        }}
        onOpened={() => {
          opened()
          analyze(picker === 'analysis')
        }}
      />
      <MakerMindCreateEdaProjectDialog open={create} onOpenChange={setCreate} />
    </>
  )
}

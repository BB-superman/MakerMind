import {usePreferences} from '@/lib/mm-preferences'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { NativeChatTurnActivity } from '../../../../../shared/native-chat/transcript/turns/native-chat-turn-activity'
import { useRetryCountdownSeconds } from '../messages/reasoning/use-retry-countdown-seconds'
import { useNativeChatDraft } from '../drafts/use-native-chat-draft'
import { routePickers, selectedStages, type RoutePrompt, registerStagePicker, type StageChoice, type Intensity, prepareMakerMindMessage, stageContext, visibleRequest } from '@/lib/makermind-prepare-message'
import { dispatchNativeChatStructuredComposerText } from '../composer/submit/native-chat-structured-composer-dispatch'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SkipForward, Check, ChevronRight, Circle, CircleDot, History, LoaderCircle, PencilLine, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { useDesignCanvas, useView } from './DesignActivity'
import { sameProject, type Project } from './design-projection'

const stages = ['需求分析', '电路设计', '原理图仿真', 'PCB 设计', 'PCB 仿真', '固件开发', '结构设计', '综合验证', '整机交付']
const labels: Record<string, string> = {
  direction:'等待选择',
  pending:'待开始', review:'待审查', revision:'待更新', paused:'已暂停', exception:'执行异常',
  approved:'已确认', draft:'已接受草稿', skipped:'已跳过', closed:'流程结束'
}
const commands: Record<string,string> = {
  submit:'提交成果', draft:'提交异常草稿', revise:'提出修改意见', retry:'重新准备',
  pause:'暂停', resume:'恢复', approve:'确认通过', acceptDraft:'接受草稿', skip:'跳过', reopen:'回退修改'
}
type SimulationTrace = {
  label?:string; metric?:string; model?:string; stats?:string
  net:string; kind:'bus'|'rc'|'rail'; refs:string[]; c:number; measured:number; stop:number; points:[number,number][]
}
function stageNames(flow?:Product | null) {
  const fifth=flow?.accepted[5] ?? (flow?.current.index===5 ? flow.current : undefined)
  return fifth?.title==='结构设计' ? [...stages.slice(0,5),'结构设计','固件开发',...stages.slice(7)] : stages
}
function stageLabel(step?:Step, queued?:Step) {
  if (queued) {
    if (queued.reuse) return '可沿用'
    return queued.status==='skipped' && !queued.requested ? '已跳过' : '待更新'
  }
  return step?.reused ? '已沿用' : step ? labels[step.status] : '待开始'
}

type Step = { requested?:string; reused?:boolean; reuse?:boolean; review?:{verdict:string;summary:string;detail:string;name:string}; intensity?:Intensity; index:number; title:string; status:string; result:string; feedback:string; revision:number; brief?:string; researchNotes?:string; research?:boolean; proposal?:boolean; evidence?:{images?:string[];traces?:SimulationTrace[];detail?:string;token?:string} }
export type Product = {
  token:string
  idea:string
  current:Step
  accepted:Step[]
  pendingSteps?:Step[]
  reopened?:Step
  history:{ at:number; command:string; before:Step }[]
}
type Active = Project & { scope:string; product:Product }
const Context = createContext<{
  active?:Active
  project?:boolean
  publish:(active?:Active)=>void
  selected?:number
  select:(index?:number)=>void
}>({publish:()=>{},select:()=>{}})

export function ProductFlow({children,project}:{children:ReactNode;project:boolean}) {
  const [active,publish] = useState<Active>()
  const [selected,select] = useState<number>()
  useEffect(()=>select(undefined),[active?.scope,active?.product.token])
  return <Context.Provider value={{active,project,publish,selected,select}}>{children}</Context.Provider>
}

export function StageNav() {
  const {active,selected,select} = useContext(Context)
  const flow = active?.product
  const current = flow?.current.index ?? 0
  const focus = selected ?? current
  const nav = useRef<HTMLElement>(null)
  useEffect(()=>{
    nav.current?.children[focus]?.scrollIntoView?.({block:'nearest',inline:'nearest'})
  },[focus,active?.scope])
  return <nav ref={nav} aria-label="设计阶段" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
      {stageNames(flow).map((title,index)=>{
        const step = flow?.accepted[index] ?? (index === current ? flow?.current : undefined)
        const saved = flow?.pendingSteps?.find(row=>row.index===index)
        const status = stageLabel(step,saved)
        const actual = flow && index === current && flow.current.status !== 'closed'
        const Icon = step?.status === 'approved' ? Check : step?.status==='skipped' ? SkipForward : actual ? CircleDot : Circle
        return <button key={title} type="button" title={title+' · '+status}
          aria-current={actual ? 'step' : undefined} aria-pressed={!!flow && focus === index}
          disabled={!flow}
          onClick={()=>{
            select(index)
            requestAnimationFrame(()=>document.querySelector('[data-product-flow]')?.scrollIntoView({block:'nearest'}))
            const width = nav.current?.closest('[data-maker-mind-workbench]')?.clientWidth ?? window.innerWidth
            updateMakerMindWorkbenchLayout({designOpen:true,chatOpen:width>=900})
            window.dispatchEvent(new Event('mm:stage-preview'))
          }}
          className={'flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] whitespace-nowrap enabled:hover:bg-accent '+(
            flow && focus === index ? 'bg-accent text-foreground' : 'text-muted-foreground'
          )}>
          <Icon className={'size-2.5 shrink-0 '+(actual || step?.status === 'approved' ? 'text-status-success' : '')}/>
          {title}{(step?.reused || saved) && <span className="text-[10px] text-muted-foreground">{status}</span>}
        </button>
      })}
    </nav>
}

export function FlowCard({flow,scope,uuid,path}:Project & {flow:Product; scope:string}) {
  const {publish,selected} = useContext(Context)
  useEffect(()=>{
    publish({scope,product:flow,uuid,path})
    return ()=>publish(undefined)
  },[publish,scope,flow,uuid,path])
  const feed = useContext(TurnFeed)
  if (feed?.messages.some(row=>row.role==='user') && (selected===undefined || selected===flow.current.index)) return null
  return <StageSummary flow={flow}/>
}

const stageViews = [null,'schematic','schematic','pcb',null,'collab','collab','review','release'] as const

import {lazy,Suspense} from 'react'
import type {Part} from './AssemblyViewer'
const AssemblyViewer=lazy(()=>import('./AssemblyViewer'))
type FilePreview={name:string;loading?:boolean;error?:string;parts?:Part[];text?:string;image?:string}

export function StageWorkspace({children}:{children:ReactNode}) {
  const {active,selected,project} = useContext(Context)
  const canvas = useDesignCanvas()
  const openView = useView()
  const flow = active?.product
  const index = selected ?? flow?.current.index ?? 0
  const step = flow?.accepted[index] ?? (flow?.current.index===index ? flow.current : flow?.pendingSteps?.find(row=>row.index===index))
  const tab = stageViews[index]
  const matches = !!active && sameProject(active,canvas)
  const available = matches && !!step && !!tab && (
    tab==='schematic' ? canvas.schematic : tab==='pcb' ? canvas.pcb : !canvas.draft
  )
  const key = [active?.scope,flow?.token,index].join(':')
  const [choice,setChoice] = useState<{key:string;design:boolean}>()
  const visible = project && !!flow
  const defaultDesign = !!available && (index===1 || !step?.result)
  const design = !visible || (choice?.key===key ? choice.design : defaultDesign)
  const lastJump = useRef('')
  const [preview,setPreview]=useState<FilePreview>()
  const request=useRef(0)
  function closePreview(){
    request.current++
    setPreview(undefined)
  }
  useEffect(()=>{
    const open=(event:Event)=>{
      const {id,segments}=(event as CustomEvent<{id:string;segments:string[]}>).detail
      const name=segments[segments.length-1]
      const version=++request.current
      setPreview({name,loading:true})
      void window.makerMind?.('project-folder',{id,segments,action:'view'}).then(result=>{
        if(request.current===version)setPreview(result?{name,...result}:undefined)
      }).catch(error=>{
        if(request.current===version)setPreview({name,error:String(error)})
      })
    }
    window.addEventListener('mm:file',open)
    return ()=>{
      window.removeEventListener('mm:file',open)
      closePreview()
    }
  },[active?.scope,project,index])
  useEffect(()=>{
    const showCanvas = () => {
      closePreview()
      lastJump.current=key
      setChoice({key,design:true})
    }
    const reset = () => {
      closePreview()
      lastJump.current=''
      setChoice({key,design:defaultDesign})
    }
    window.addEventListener('mm:workspace',showCanvas)
    window.addEventListener('mm:stage-preview',reset)
    return ()=>{
      window.removeEventListener('mm:workspace',showCanvas)
      window.removeEventListener('mm:stage-preview',reset)
    }
  },[key,defaultDesign])
  useEffect(()=>{
    if (!visible || !design || !available || !tab) {
      lastJump.current=''
      return
    }
    if (lastJump.current===key) return
    lastJump.current=key
    openView(tab)
  },[visible,design,available,tab,key,openView])
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    {preview && <>
      <header className="flex items-center gap-2 border-b px-3 py-2 text-sm">
        <strong className="mr-auto truncate">{preview.name}</strong>
        <Button size="xs" variant="ghost" onClick={closePreview}>返回工作区</Button>
      </header>
      {preview.loading && <p className="p-3 text-sm">正在读取 {preview.name}…</p>}
      {preview.error && <p className="break-all p-3 text-sm text-destructive">{preview.error}</p>}
      {preview.parts && <Suspense fallback={<p>正在加载三维视图…</p>}><AssemblyViewer parts={preview.parts}/></Suspense>}
      {preview.text!==undefined && <div className="overflow-auto p-4 select-text"><CommentMarkdown variant="document" content={preview.text}/></div>}
      {preview.image && <img src={preview.image} alt={preview.name} className="min-h-0 flex-1 object-contain"/>}
    </>}
    {!preview && visible && <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <strong className="truncate text-sm">{stageNames(flow)[index]}</strong>
      <span className="mr-auto text-xs text-muted-foreground">{stageLabel(step,flow?.pendingSteps?.find(row=>row.index===index))}</span>
      <Button size="xs" variant={design?'ghost':'secondary'} aria-pressed={!design}
        onClick={()=>setChoice({key,design:false})}>{index===2 || index===4 ? '仿真报告' : '阶段成果'}</Button>
      <Button size="xs" variant={design?'secondary':'ghost'} aria-pressed={design}
        onClick={()=>setChoice({key,design:true})}>{available && tab==='schematic'?'原理图':available && tab==='pcb'?'PCB':'设计画布'}</Button>
    </header>}
    <div className={design && !preview?'flex min-h-0 min-w-0 flex-1':'hidden'}>{children}</div>
    {!preview && !design && flow && <StageResult key={key} step={step} flow={flow}/>}
  </div>
}

function money(value:string) {
  const amount = value.replace(/[¥￥元*\s]/g,'')
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(amount)) return null
  const [whole,fraction=''] = amount.split('.')
  return BigInt(whole+fraction.padEnd(6,'0'))
}

function displayYuan(value:bigint) {
  return '¥'+(value/1000000n)+'.'+String(value%1000000n).padStart(6,'0').replace(/0{1,4}$/,'')
}

function summarizeCosts(text:string) {
  const lines = text.split(/\r?\n/).map(line=>line.trim())
  const start = lines.findIndex(line=>line.startsWith('|') && line.includes('单台用量') &&
    line.includes('实购量') && line.includes('阶梯单价') && line.includes('本批采购'))
  if (start<0) return null
  const shortage:string[] = []
  const pending:string[] = []
  const seen = new Set<string>()
  let usage = BigInt(0)
  let purchase = BigInt(0)
  let priced = 0
  for (const line of lines.slice(start+2)) {
    if (!line.startsWith('|')) break
    const cells = line.slice(1).replace(/\|$/,'').split('|').map(cell=>cell.trim())
    if (cells.length!==7) return null
    const [name,count,buy,price,used,paid] = cells
    const code = name.match(/\bC\d+\b/i)?.[0].toUpperCase()
    const unit = money(price)
    if (/缺货|无库存|库存不足/.test(price)) shortage.push(name)
    else if (!code || seen.has(code) || !unit || !/^[1-9]\d*$/.test(count) || !/^[1-9]\d*$/.test(buy) ||
      BigInt(buy)<BigInt(count) || unit*BigInt(count)!==money(used) || unit*BigInt(buy)!==money(paid)) {
      pending.push(name)
    } else {
      usage+=unit*BigInt(count)
      purchase+=unit*BigInt(buy)
      priced++
    }
    if (code) seen.add(code)
  }
  const total = priced+shortage.length+pending.length
  return total ? {priced,total,usage,purchase,shortage,pending} : null
}

function ComponentCosts({text}:{text:string}) {
  const costs = useMemo(()=>summarizeCosts(text),[text])
  if (!costs) return null
  const {priced,total,usage,purchase,shortage,pending} = costs
  return <section aria-label="元器件核价" className="mb-5 space-y-2 border-b pb-4 text-xs">
    <div className="flex flex-wrap gap-x-4 gap-y-2 font-medium">
      <span>元器件已核价 {priced}/{total}</span>
      {priced>0 && <><span>单台耗用小计 {displayYuan(usage)}</span><span>本批采购小计 {displayYuan(purchase)}</span></>}
    </div>
    {shortage.length>0 && <p>缺货或库存不足 · {shortage.join('、')}</p>}
    {pending.length>0 && <p className="text-muted-foreground">待核对 · {pending.join('、')}</p>}
  </section>
}

function Waveforms({traces}:{traces:SimulationTrace[]}) {
  const [selected,setSelected] = useState(0)
  const trace = traces[selected] ?? traces[0]
  if (!trace?.points.length) return null
  const volts = trace.points.map(p=>p[1])
  const low = Math.min(...volts)
  const high = Math.max(...volts)
  const points = trace.points.map(([t,v])=>
    (55+370*t/trace.stop)+','+(135-115*(v-low)/(high-low || 1))).join(' ')
  const duration = trace.stop>=0.001 ? (trace.stop*1000).toFixed(1)+' ms' : (trace.stop*1e6).toFixed(2)+' µs'
  const metric = trace.metric ?? (trace.kind==='rail' ? '压降 '+(trace.measured*1000).toFixed(2)+' mV' :
    '30% → 70% '+(trace.kind==='bus' ? (trace.measured*1e9).toFixed(1)+' ns' : (trace.measured*1000).toFixed(2)+' ms'))
  return <div className="mb-4 rounded-lg border p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <select aria-label="仿真波形" className="rounded border bg-background p-1" value={selected}
        onChange={event=>setSelected(Number(event.target.value))}>
        {traces.map((row,i)=><option key={i} value={i}>{row.net} {row.label ?? (row.kind==='bus' ? Math.round(row.c*1e12)+' pF' : row.refs.join(' · '))}</option>)}
      </select>
      <strong>{metric}</strong>
    </div>
    <svg viewBox="0 0 450 166" role="img" aria-label={trace.net+' 电压随时间变化'} className="mt-2 w-full">
      <path d="M55 20H425 M55 77H425 M55 135H425" stroke="currentColor" opacity=".18"/>
      <polyline points={points} stroke="currentColor" className="text-status-success" strokeWidth="2.3" fill="none"/>
      <g fill="currentColor" fontSize="11">
        <text x="2" y="24">{high.toFixed(3)} V</text><text x="2" y="139">{low.toFixed(3)} V</text>
        <text x="55" y="154">0</text><text x="425" y="154" textAnchor="end">{duration}</text>
      </g>
    </svg>
    <div>{trace.stats}</div>
    <div className="text-muted-foreground">ngspice · {trace.net} · {trace.refs.join('、')} · {trace.model ?? (trace.kind==='rail'?'仅由标称电容供电':'理想 RC 支路')}</div>
  </div>
}

function BoardSimulationReport({scope,token,working}:{scope:string;token:string;working:boolean}) {
  const [report,setReport]=useState<{detail:string;images:string[]}>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let live=true
    setError('')
    void window.makerMind?.('chat-session',{scope,token,action:'pcb-simulation-preview'})
      .then(value=>{if(live)setReport(value)})
      .catch(reason=>{if(live){setReport(undefined);setError(String(reason))}})
    return ()=>{live=false}
  },[scope,token,working])
  if(error)return <p className="text-chat-warning">{error}</p>
  if(!report)return null
  return <div className="space-y-3">
    <CommentMarkdown variant="document" content={report.detail}/>
    {report.images.map((src,i)=><img key={i} className="w-full rounded-lg border" src={src} alt={'PCB 仿真图 '+(i+1)}/>)}
  </div>
}

function StageResult({step,flow}:{step?:Step;flow:Product}) {
  const {active}=useContext(Context)
  const feed=useContext(TurnFeed)
  const [checking,setChecking]=useState(false)
  const [restoring,setRestoring]=useState(false)
  const checkStage=async()=>{
    if(!active || !window.makerMind || checking) return
    setChecking(true)
    try {
      await window.makerMind('chat-session',{scope:active.scope,action:'review-stage',token:flow.token})
    } catch(error) {
      toast.error(String(error))
    } finally {
      setChecking(false)
    }
  }
  const [revision,setRevision] = useState(step?.revision)
  const [details,setDetails] = useState(false)
  useEffect(()=>{setRevision(step?.revision);setDetails(false)},[step?.index,step?.revision])
  const versions = new Map<number,Step>()
  for (const {before} of flow.history) {
    if (before.index!==step?.index || !before.result) continue
    const saved=versions.get(before.revision)
    if (saved?.status==='review' || saved?.status==='direction') continue
    versions.set(before.revision,before)
  }
  if (flow.reopened?.index===step?.index && flow.reopened?.result) versions.set(flow.reopened.revision,flow.reopened)
  if (step?.result) versions.set(step.revision,step)
  const result = versions.get(revision ?? 0) ?? step
  const report=result?.proposal ? result.researchNotes : result?.brief
  const restoreReport=async () => {
    if(!active || !result || restoring || !window.makerMind)return
    setRestoring(true)
    try {
      const session=await window.makerMind('chat-session',{scope:active.scope,action:'product',command:'restoreReport',token:flow.token,index:result.revision})
      if(!session?.product)throw Error('请重新打开项目')
      toast.success('已恢复为新版本，请检查需求分析')
    } catch (error) {
      toast.error(String(error))
    } finally {
      setRestoring(false)
    }
  }
  return <section aria-label="阶段成果预览"  className="min-h-0 flex-1 overflow-auto bg-background p-5 select-text">
    {result?.index===4 && active && <BoardSimulationReport key={active.scope+(result.evidence?.token ?? flow.token)}
      scope={active.scope} token={result.evidence?.token ?? flow.token} working={!!feed?.working}/>}
    {result?.result ? <>
      <div className="mb-4 flex flex-wrap items-center gap-2 border-b pb-3">
        <select aria-label="成果版本" className="rounded-md border bg-background px-2 py-1 text-xs"
          value={result.revision} onChange={event=>{setRevision(Number(event.target.value));setDetails(false)}}>
          {[...versions.keys()].reverse().map(v=><option key={v} value={v}>v{v}{v===step?.revision ? (step?.status==='revision' || flow.pendingSteps?.includes(step) ? ' · 历史' : ' · 最新') : ''}</option>)}
        </select>
        {result.index===0 && result.brief && result.status==='review' && flow.current.index===0 &&
          flow.current.status==='review' && result.revision!==flow.current.revision &&
          <Button size="xs" variant="outline" disabled={restoring || feed?.working} onClick={restoreReport}>
            恢复 v{result.revision} 为新版
          </Button>}
        {report && <Button size="xs" variant="outline" onClick={()=>setDetails(!details)}>
          {details?'返回方案':'查看调研原文'}
        </Button>}
        {result.index===flow.current.index && result.revision===flow.current.revision && flow.current.status==='review' &&
          <Button size="xs" variant="outline" disabled={checking || feed?.working} onClick={checkStage}>
            {checking ? <><LoaderCircle className="size-3 animate-spin"/>正在核对工程</> : result.review?'重新审查':'工程审查'}
          </Button>}
        {step?.status==='revision' && <span className="text-xs text-muted-foreground">新版准备中，当前展示上次成果</span>}
      </div>
      {result.review && <div className="mb-4 border-b pb-3">
        <CommentMarkdown variant="document" content={result.review.detail}/>
      </div>}
      {result.index===0 && !details && <ComponentCosts text={result.result}/>}
      {result.index===2 && result.evidence?.traces?.length ? <Waveforms key={result.revision} traces={result.evidence.traces}/> : null}
      {result.evidence?.images?.map((src,i)=><img key={i} className="mb-3 w-full rounded-lg border" src={src} alt={result.title+'预览'}/>)}
      <CommentMarkdown variant="document" content={[2,5,6,7,8].includes(result.index) && result.evidence?.detail
        ? result.evidence.detail : details && report ? report : result.result}/>
    </> : result?.index===4 ? null : <div className="mx-auto max-w-xl space-y-3 py-6">
      <h3 className="text-sm font-medium">{step ? '本阶段尚未提交成果' : '此阶段尚未开始'}</h3>
      {step?.index===0 && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{flow.idea}</p>}
    </div>}
  </section>
}

function StageSummary({flow}:{flow:Product}) {
  const {project,selected} = useContext(Context)
  const {current,accepted} = flow
  const index = selected ?? current.index
  const queued=flow.pendingSteps?.find(row=>row.index===index)
  const step = accepted[index] ?? (index === current.index ? current : queued)
  const state = stageLabel(step,queued)
  const title = stageNames(flow)[index]
  const records = flow.history.filter(row=>row.before.index === index)
  return <section data-product-flow="" aria-label="阶段审查" className="mx-1 my-1 max-h-[min(46vh,30rem)] shrink-0 overflow-y-auto rounded-xl border bg-background text-xs">
    {!project && <StageNav />}
    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-muted px-4 py-3">
      <strong className="text-sm">{title}</strong>
      <span aria-live="polite" className="text-muted-foreground">{state}{step?.revision ? ' · v'+step.revision : ''}</span>
    </header>
    <div className="space-y-3 p-4">
      <p className="break-words text-muted-foreground">{flow.idea}</p>
      {records.length>0 && <details>
        <summary className="flex cursor-pointer items-center gap-1 text-muted-foreground"><History className="size-3"/>操作记录 · {records.length}</summary>
        {records.map(({command,at,before},i)=><div key={i} className="border-b py-1.5">
          <div className="flex justify-between"><span>{commands[command] ?? command}</span><time>{new Date(at).toLocaleString('zh-CN')}</time></div>
          {before.result && <p className="whitespace-pre-wrap break-words text-muted-foreground">操作前 v{before.revision} · {before.result}</p>}
          {before.feedback && <p className="whitespace-pre-wrap break-words">{before.feedback}</p>}
        </div>)}
      </details>}
      {step?.result && <div className="rounded-md bg-muted/50 p-2"><strong>成果 · v{step.revision}</strong><p className="mt-1 whitespace-pre-wrap break-words">{step.index===2 ? step.result.split(/\n\s*##\s/)[0] : step.result}</p></div>}
      {step?.feedback && <p className="whitespace-pre-wrap break-words">修改意见　{step.feedback}</p>}
    </div>
  </section>
}

async function sendStageRequest(feed:Feed,text:string) {
  const {transport,scope} = feed
  if (!transport || transport.sendBlockedReason) {
    throw Error(transport?.sendBlockedReason || '会话尚未就绪，请稍后重试')
  }
  const targetSelection = transport.harnessSwitch?.targetSelection
  const tag = (targetSelection?.agent ?? feed.agent)==='pi'
    ? await prepareMakerMindMessage(scope,text) : await stageContext(scope,text)
  if (!tag) throw Error('未读取到阶段要求，请重新打开项目')
  const result = await dispatchNativeChatStructuredComposerText(transport,text+tag,[],[],
    targetSelection ? {targetSelection} : {})
  if (!result.accepted) throw Error(result.error || '发送失败，请重试')
}

function QuestionBar({feed,answer,focus}:{feed:Feed;answer:string;focus:()=>void}) {
  const [sending,setSending] = useState(false)
  const locked = useRef(false)
  const lines = answer.trim().split(/\r?\n/).map(line=>line.replace(/\*\*/g,'').trim()).filter(Boolean)
  const start = lines.findLastIndex(line=>/^想问你[：:]/.test(line))
  if (start<0) return null
  const question = lines[start].slice(4).trim()
  const options = lines.slice(start+1).filter(line=>/^[A-D][.、．)）]/.test(line))
    .map(line=>line.slice(2).replace(/[（(]推荐[）)]$/,'').trim()).filter(Boolean)
  if (!question || options.length<2 || options.length>4) return null
  const choose = async (value:string) => {
    if (locked.current) return
    locked.current = true
    setSending(true)
    try {
      await sendStageRequest(feed,'我选：'+value)
    } catch (error) {
      locked.current = false
      setSending(false)
      toast.error(String(error))
    }
  }
  if (sending) return <p role="status" className="mb-2 text-sm">正在提交选择…</p>
  return <section aria-label="需求提问"
    className="mb-2 max-h-[42vh] overflow-auto rounded-2xl border border-chat-composer-border bg-chat-composer-surface p-2 text-sm text-chat-foreground shadow-sm">
    <h3 className="px-2 pt-1.5 pb-3 font-semibold text-chat-foreground-strong">{question}</h3>
    <div className="space-y-1">
      {options.map((option,i)=><button type="button" key={i} onClick={()=>choose(option)}
        className="group flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-transparent bg-chat-user-surface px-3 py-2.5 text-left leading-relaxed transition-colors hover:border-chat-composer-border hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-chat-focus-ring">
        <span className="min-w-0 flex-1 break-words">{option}</span>
        {i===0 && <span className="shrink-0 rounded-md bg-status-success-background px-1.5 py-0.5 text-xs font-medium text-status-success">推荐</span>}
        <ChevronRight aria-hidden className="size-4 shrink-0 text-chat-foreground-faint transition-transform group-hover:translate-x-0.5"/>
      </button>)}
    </div>
    <div className="mt-2 flex items-center justify-end gap-1">
      <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={()=>choose('你来定')}>
        <Sparkles aria-hidden className="size-3.5"/>你来定
      </Button>
      <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={focus}>
        <PencilLine aria-hidden className="size-3.5"/>自己填写
      </Button>
    </div>
  </section>
}

function awaitingStart(flow:Product,feed:Feed) {
  const last = flow.history.at(-1)
  if (flow.current.status!=='pending' || !last) return false
  if (last.before.index>=flow.current.index && last.before.status!=='direction') return false
  const user = feed.messages.findLast(row=>row.role==='user')
  if (user?.timestamp) return user.timestamp < last.at
  return !user || !messageText(user).startsWith('开始'+flow.current.title+'。')
}

const executionModes = [
  ['quick','快速','优先完成核心任务和必要检查'],
  ['standard','标准','完整执行日常设计与检查'],
  ['deep','冗余','在标准基础上额外检查设计余量，耗时和模型用量可能增加']
] as const

function ExecutionSwitch({value,onChange,disabled}:{value:Intensity;onChange:(level:Intensity)=>void;disabled?:boolean}) {
  return <div role="group" aria-label="执行方式" className="inline-flex shrink-0 rounded-lg border border-chat-composer-border bg-muted p-0.5">
    {executionModes.map(([level,label,hint])=>
      <button type="button" key={level} aria-pressed={value===level} disabled={disabled}
        title={hint}
        className={'rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary '+
          (value===level?'bg-background text-foreground shadow-sm':'text-muted-foreground hover:text-foreground')}
        onClick={()=>onChange(level)}>{label}</button>)}
  </div>
}

function IntensityBar({choice}:{choice:StageChoice}) {
  const {intensity:defaultLevel}=usePreferences()
  const [chosen,setValue]=useState<Intensity>()
  const value=chosen??defaultLevel
  return <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-chat-composer-border bg-chat-user-surface p-2 pl-3">
    <span className="mr-auto text-sm font-medium">{choice.title}</span>
    <ExecutionSwitch value={value} onChange={setValue}/>
    <Button type="button" variant="ghost" size="sm" onClick={()=>choice.finish()}>取消</Button>
    <Button type="button" onClick={()=>choice.finish(value)}>{choice.title==='需求分析'?'开始分析':'同意并继续'}</Button>
  </div>
}

export function StageDecision({scope,focus}:{scope:string;focus:()=>void}) {
  const {active,selected} = useContext(Context)
  const feed = useContext(TurnFeed)
  const [busy,setBusy] = useState(false)
  const locked = useRef(false)
  const [failure,setFailure] = useState<{scope:string;token:string;message:string}>()
  const [route,setRoute]=useState<{token:string;index:number}>()
  const [selection,setSelection]=useState<{token:string;level:Intensity}>()
  const {intensity:defaultLevel}=usePreferences()
  const [prompt,setPrompt] = useState<RoutePrompt>()
  useEffect(()=>{
    if (selected!==undefined) selectedStages.set(scope,selected)
    return ()=>{ selectedStages.delete(scope) }
  },[scope,selected])
  useEffect(()=>{
    let activePrompt:RoutePrompt | undefined
    routePickers.set(scope,request=>{
      if(activePrompt) return request.finish()
      activePrompt=request
      setPrompt({...request,finish:targets=>{
        if(activePrompt!==request) return
        activePrompt=undefined
        setPrompt(undefined)
        request.finish(targets)
      }})
    })
    return ()=>{
      routePickers.delete(scope)
      activePrompt?.finish()
      setPrompt(undefined)
    }
  },[scope])
  const [choice,setChoice] = useState<StageChoice>()
  useEffect(()=>{
    let pending:StageChoice | undefined
    setChoice(undefined)
    const unregister=registerStagePicker(scope,request=>{
      if(pending) return request.finish()
      pending=request
      setChoice({title:request.title,finish:level=>{
        if(pending!==request) return
        pending=undefined
        setChoice(undefined)
        request.finish(level)
      }})
    })
    return ()=>{
      unregister()
      pending?.finish()
    }
  },[scope])
  if (prompt) return <div role="group" aria-label="选择修改范围" className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-primary bg-chat-user-surface p-3">
    <strong className="w-full text-sm">你想修改哪一部分？</strong>
    {prompt.choices.map(item=><Button key={item.index} type="button" size="sm" variant="outline"
      onClick={()=>prompt.finish([item.index])}>{item.title}</Button>)}
    {prompt.multiple && <Button type="button" size="sm" onClick={()=>prompt.finish(prompt.choices.map(c=>c.index))}>一起修改</Button>}
    <Button type="button" size="sm" variant="ghost" onClick={()=>prompt.finish()}>取消</Button>
  </div>
  if (choice) return <IntensityBar choice={choice}/>
  if (!active || active.scope !== scope) return null
  const {current,token} = active.product
  if (selected !== undefined && selected !== current.index) return null
  if (feed?.scope===scope && feed.working) return null
  const start = feed?.scope===scope && (awaitingStart(active.product,feed) || (current.status==='revision' && !current.feedback && active.product.history.at(-1)?.command==='reopen'))
  const direction = current.status==='direction'
  const optional = [2,4,5,6].includes(current.index) && ['pending','revision'].includes(current.status)
  if (!optional && !start && feed?.scope===scope && current.index<=2 && ['pending','revision'].includes(current.status)) {
    const row = feed.messages.findLast(row=>row.role==='user' || (row.role==='assistant' && !!messageText(row).trim()))
    return row?.role==='assistant' ? <QuestionBar key={row.id} feed={feed} answer={messageText(row)} focus={focus}/> : null
  }
  if (!optional && !start && !direction && current.status !== 'review' && current.status !== 'exception') return null
  const exception = current.status === 'exception'
  const final = current.index === stages.length - 1
  const advancing = !start && !direction && !final && !exception
  const intensity = selection?.token===token ? selection.level : defaultLevel
  const names = stageNames(active.product)
  let first = current.index + 1
  if(advancing) for (const prior of active.product.pendingSteps ?? []) {
    if(prior.index!==first || !(prior.reuse || prior.status==='skipped' && !prior.requested)) break
    first++
  }
  let last = first
  while ([2,4,5,6].includes(last)) last++
  const destination = advancing && route?.token===token ? route.index : first
  const skipped = names.slice(first,destination)
  const confirm = async (skip = false) => {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setFailure(undefined)
    let next:Product = active.product
    try {
      if (!window.makerMind) throw Error('无法连接项目')
      if (!final || start) {
        if (!feed || feed.scope!==scope || !feed.transport) throw Error('会话尚未就绪，请稍后重试')
        if (feed.transport.sendBlockedReason) throw Error(feed.transport.sendBlockedReason)
      }
      if (optional && !start && !skip && current.index===2) {
        const reviewed = await window.makerMind('chat-session',{scope,action:'review-brief',token,
          content:'原理图仿真成果｜已复核当前原理图的仿真结果，请查看详细报告。'})
        if(reviewed?.product?.current.status!=='review') throw Error('当前阶段已变化，请查看最新进度')
        await window.makerMind('chat-session',{scope,action:'review-stage',token:reviewed.product.token})
        return
      }
      const resume = (start || optional) && !skip
      const session = await window.makerMind('chat-session',resume ? {scope,action:'get'} : {
        scope,action:'product',token,intensity,destination:skipped.length ? destination : undefined,command:skip ? 'skip' : exception ? 'acceptDraft' : 'approve'
      })
      if (!session?.product || (resume && session.product.token!==token)) throw Error('阶段已变化，请重新打开项目')
      next = session.product
      if (next.current.status==='closed') {
        toast.success('已确认交付')
        return
      }
      if (!feed || !(next.current.status==='pending' || start && next.current.status==='revision')) throw Error('阶段状态已变化')
      await sendStageRequest(feed,next.current.research && next.current.index===0
        ? '开始需求分析。方向已确认，按已定方案补齐调研、选型和核价，提交详细方案后等待审查。'
        : '开始'+next.current.title+'。请依据已确认的方案执行本阶段，完成后停下等我审查。')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setFailure({scope,token:next.token,message})
      toast.error(message)
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  return <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-chat-composer-border bg-chat-user-surface p-2 pl-3">
    {current.review && current.status==='review' && <div role="status" className="w-full text-sm">
      <strong>{current.review.verdict}</strong>　{current.review.summary}
    </div>}
    <span role="status" className="flex items-center gap-2 text-sm font-medium text-chat-foreground-strong">
      <CircleDot aria-hidden className="size-4 shrink-0" />
      {optional ? current.title+' · '+(start ? '待启动' : '尚未送审') : advancing && last>first ? <>
        {current.title} →
        <select aria-label="下一阶段" disabled={busy} value={destination}
          className="rounded-md border border-chat-composer-border bg-background px-2 py-1 text-sm text-foreground"
          onChange={event=>setRoute({token,index:Number(event.target.value)})}>
          {names.slice(first,last+1).map((name,i)=>
            <option key={name} value={first+i}>{name}{i ? '（跳过 '+i+' 项）' : ''}</option>)}
        </select>
      </> : advancing ? current.title+' → '+names[first] :
        current.title+' · '+(start ? '待启动' : 'v'+current.revision+' 待确认')}
    </span>
    {!optional && skipped.length>0 && <span role="status" className="text-sm text-muted-foreground">将跳过：{skipped.join('、')}</span>}
    <div className="ml-auto flex flex-wrap items-center gap-2">
      {optional && <Button type="button" variant="outline" disabled={busy} onClick={()=>void confirm(true)}>跳过并进入{names[first]}</Button>}
      {advancing && <ExecutionSwitch value={intensity} disabled={busy} onChange={level=>setSelection({token,level})}/>}
      <Button type="button" className="h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90" disabled={busy} onClick={()=>void confirm()}>
        {busy ? '提交中…' : direction ? '确认方向，完善方案' : start ? '开始'+current.title : optional ? (current.index===2 ? '复算并送审' : '继续'+current.title) : exception ? '接受异常草稿' : final ? '确认交付' : skipped.length ? '同意并进入'+names[destination] : '同意并继续'}
      </Button>
    </div>
    {failure?.scope===scope && failure.token===token && <p role="alert" className="w-full text-sm text-chat-warning">{failure.message}</p>}
  </div>
}
type Feed = {
  scope:string
  agent:string
  transport?:NativeChatStructuredComposerTransport
  messages:readonly NativeChatMessage[]
  working:boolean
  activity?:NativeChatTurnActivity | null
  stop?:()=>void
}
export const TurnFeed = createContext<Feed | null>(null)

function messageText(row:NativeChatMessage) {
  return row.blocks.map(block=>block.type==='text' && !(row.role==='assistant' && caption(block.text)) ? block.text : '').join('\n')
}

export function useProductChat() {
  const feed = useContext(TurnFeed)
  const {active} = useContext(Context)
  return !!feed && active?.scope===feed.scope
}

export function useProductTranscript(projected:NativeChatMessage[]) {
  const compact = useProductChat()
  const feed = useContext(TurnFeed)
  const working = feed?.working
  const conversation = useMemo(()=>{
    if (!compact) return projected
    const visible:NativeChatMessage[] = []
    let answer:NativeChatMessage | undefined
    for (const row of projected) {
      if (row.role==='user') {
        if (answer) visible.push(answer)
        answer = undefined
        visible.push(row)
      } else if (row.role==='assistant' && messageText(row).trim()) {
        answer = row
      } else if (row.role==='system' && !row.blocks.some(block=>block.type==='text' &&
          block.failure?.kind==='providerRetrying')) {
        visible.push(row)
      } else if (row.blocks.some(block=>block.type==='tool-call')) {
        answer = undefined
      }
    }
    if (!working && answer && !/想问你[：:][^\n]+\s+A[.、．)）][^\n]+\s+B[.、．)）]/.test(messageText(answer))) visible.push(answer)
    return visible
  },[compact,projected,working])
  return {conversation,compact}
}

// Only explicit model captions describe work. Bind each caption to the next batch.
function caption(value:unknown) {
  if (typeof value !== 'string') return
  const title = value.match(/^\s*(?:#\s*)?任务卡[｜|]([^\r\n]+)/)?.[1].trim()
  if (title && title.length<=60 && !/[\\/<>{}`]|https?:|[\u0000-\u001f]/i.test(title)) return title
  return undefined
}

function taskTitles(rows:readonly NativeChatMessage[]) {
  const titles = new Map<NativeChatMessage['blocks'][number],string>()
  let pending:string | undefined
  for (const row of rows) {
    for (const block of row.blocks) {
      if (block.type==='text' && row.role==='assistant') pending=caption(block.text)
      if (block.type==='tool-result') pending=undefined
      if (block.type!=='tool-call') continue
      const input = block.input as {command?:unknown;cmd?:unknown} | undefined
      const title = caption(input?.command ?? input?.cmd) ?? pending
      if (title) titles.set(block,title)
    }
  }
  return {titles,pending}
}

export function TurnCard({id}:{id:string}) {
  const feed = useContext(TurnFeed)
  const {active,selected,project} = useContext(Context)
  if (!feed || !active || active.scope!==feed.scope) return null
  const index = feed.messages.findLastIndex(row=>row.role==='user')
  const user = feed.messages[index]
  if (!user || user.id!==id) return null
  const flow = active.product
  if (selected!==undefined && selected!==flow.current.index) return null
  return <ActivityCard feed={feed} user={user} rows={feed.messages.slice(index+1)}
    flow={flow} project={project}/>
}

type Timing = {start:number;end?:number}

function Elapsed({intervals,partial=false}:{intervals:Timing[];partial?:boolean}) {
  const running = intervals.some(item=>item.end===undefined)
  const [now,setNow] = useState(Date.now)
  useEffect(()=>{
    if (!running) return
    setNow(Date.now())
    const timer = window.setInterval(()=>setNow(Date.now()),1000)
    return ()=>window.clearInterval(timer)
  },[running])
  if (!intervals.length) return null
  let elapsed = 0
  let last = 0
  for (const {start,end=now} of [...intervals].sort((a,b)=>a.start-b.start)) {
    elapsed += Math.max(0,end-Math.max(last,start))
    last = Math.max(last,end)
  }
  const value = elapsed<1000 && !running ? '<1' : Math.floor(elapsed/1000)
  return <span className="shrink-0 tabular-nums text-muted-foreground" title={partial?'部分任务缺少计时记录':'运行时长'}>
    {partial?'已记录 ':''}{value} 秒
  </span>
}

const observedCalls = new Map<string,Timing>()

type LayoutImage = {src:string; caption:string; version:number; time:number}

function BoardLayout({scope,token,completed,startedAt}:{
  scope:string;token:string;completed:number;startedAt:number
}) {
  const [readback,setReadback] = useState<{counts:number[];time:number}>()
  const [image,setImage] = useState<LayoutImage>()
  const [expanded,setExpanded] = useState(false)
  const previous = image && image.time < startedAt
  const modified = useRef({summary:0,image:0})
  useEffect(()=>{
    let active=true
    for (const command of ['summary','image'] as const) {
      const index = modified.current[command]
      void window.makerMind?.('chat-session',{scope,token,action:'board-preview',command,index})
        .then(result=>{
          if (!active || result?.unchanged) return
          modified.current[command] = result?.time ?? 0
          if (command==='summary') setReadback(result?.counts ? result : undefined)
          else setImage(result?.src ? result : undefined)
        })
        .catch(()=>{})
    }
    return ()=>{active=false}
  },[scope,token,completed])
  return <>
    {readback && readback.time >= startedAt && <div className="rounded-lg bg-muted px-3 py-2">
      <span className="text-muted-foreground">嘉立创回读 · {new Date(readback.time).toLocaleTimeString()}</span>
      <div className="mt-1 flex flex-wrap gap-x-4 font-medium">
        {['器件','线段','过孔','铺铜区'].map((item,i)=><span key={item}>{item} {readback.counts[i]}</span>)}
      </div>
    </div>}
    {image && <figure className="overflow-hidden rounded-lg border bg-card text-card-foreground">
    <figcaption className="flex items-center justify-between px-3 py-2 font-medium">
      {previous ? '上版布局 · 正在更新' : 'PCB 布局预览 · v'+image.version}
      <Button size="xs" variant="ghost" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?'收起':'放大'}
      </Button>
    </figcaption>
    {(!previous || expanded) && <img src={image.src} alt="板框、安装孔和器件位置" className={expanded?'w-full':'max-h-64 w-full object-contain'}/>}
    {!previous && image.caption && <p className="px-3 py-2 text-sm leading-relaxed">{image.caption}</p>}
  </figure>}
  </>
}

function ActivityCard({feed,user,rows,flow,project}:{
  feed:Feed;user:NativeChatMessage;rows:readonly NativeChatMessage[];flow:Product;project?:boolean
}) {
  const {current} = flow
  const {draft,setDraft} = useNativeChatDraft(feed.scope,()=>false)
  const retry = feed.working ? feed.activity?.retry : undefined
  const seconds = useRetryCountdownSeconds(retry?.retryAt)
  const blocks = rows.flatMap(row=>row.blocks)
  const failure = blocks.findLast(block=>block.type==='text' && block.failure)
  const error = failure?.type==='text' ? failure : undefined
  const latest = rows.findLast(row=>row.role==='assistant' && messageText(row).trim())
  const failed = error && !feed.working && (!latest || rows.indexOf(latest)<=rows.findLastIndex(row=>row.blocks.includes(error)))
  const timestamps = new Map(rows.flatMap(row=>row.blocks.map(block=>[block,row] as const)))
  const calls = blocks.filter(block=>block.type==='tool-call')
  const callKey = (id:string) => [feed.scope,user.id,id].join(':')
  const answer = latest && messageText(latest).trim()
  const submitted = useRef<string | undefined>(undefined)
  const started = useRef(false)
  const [submissionError,setSubmissionError] = useState('')
  useEffect(()=>{
    if (feed.working) {
      setSubmissionError('')
      started.current = true
      return
    }
    const tagged = answer?.includes('<!--mm-submit:')
    const ready = current.index===0 ? /^\s*[*# ]*(我的建议|方案草案)/.test(answer ?? '') :
      current.index===1 ? /^\s*[*# ]*原理图成果[｜|]/.test(answer ?? '') :
      current.index===3 ? /^\s*[*# ]*PCB\s*成果[｜|]/i.test(answer ?? '') :
      current.index===4 ? /^\s*[*# ]*PCB\s*仿真成果[｜|]/i.test(answer ?? '') :
      [5,6,7,8].includes(current.index) ? (answer ?? '').trimStart().startsWith(current.title+'成果｜') :
      current.index===2 && /^\s*[*# ]*原理图仿真成果[｜|]/.test(answer ?? '')
    if (failed || !answer || !['pending','revision'].includes(current.status)) return
    if (tagged ? !answer.includes('"token":"'+flow.token+'"') : !started.current || !ready) return
    if (submitted.current===flow.token) return
    submitted.current=flow.token
    started.current = false
    void window.makerMind?.('chat-session',{scope:feed.scope,action:tagged?'submit-stage':'review-brief',
      token:flow.token,content:answer}).then(session=>{
        if(session?.product?.current.status==='review')
          return window.makerMind?.('chat-session',{scope:feed.scope,action:'review-stage',token:session.product.token})
        return undefined
      }).catch(error=>{
        submitted.current=undefined
        setSubmissionError(String(error))
      })
  },[feed.scope,feed.working,flow.token,current.status,current.index,failed,answer])
  const results = new Map(blocks.filter(block=>block.type==='tool-result' && !!block.callId)
    .map(block=>[block.type==='tool-result' ? block.callId : undefined,block]))
  useEffect(()=>{
    // Some search providers publish state changes without a duration.
    const now = Date.now()
    for (const call of calls) {
      if (!call.callId || call.durationMs!=null) continue
      const key = callKey(call.callId)
      const seen = observedCalls.get(key)
      const settled = results.has(call.callId) || call.state==='completed' || call.state==='failed'
      if (!seen && !settled && feed.working) {
        if (observedCalls.size>=1000) observedCalls.delete(observedCalls.keys().next().value!)
        observedCalls.set(key,{start:now})
      } else if (seen && !seen.end && (settled || !feed.working)) {
        observedCalls.set(key,{...seen,end:now})
      }
    }
  })
  const {titles,pending} = taskTitles(rows)
  const groups = new Map<string,{done:number;bad:number;open:number;times:Timing[]}>()
  for (const call of calls) {
    const label = titles.get(call) ?? ''
    const group = groups.get(label) ?? {done:0,bad:0,open:0,times:[] as Timing[]}
    const result = call.callId ? results.get(call.callId) : undefined
    if (call.state==='failed' || (result?.type==='tool-result' && result.isError)) group.bad++
    else if (call.state==='completed' || result) group.done++
    else group.open++
    const row = timestamps.get(call)
    const start = row?.timestamp
    const end = (result && timestamps.get(result)?.timestamp) ?? row?.completedAt
    const settled = !!result || call.state==='completed' || call.state==='failed'
    const observed = call.callId ? observedCalls.get(callKey(call.callId)) : undefined
    if (settled && call.durationMs!=null) {
      const origin = start ?? (end!=null ? end-call.durationMs : undefined)
      if (origin!=null) group.times.push({start:origin,end:origin+call.durationMs})
    } else if (start!=null && settled && end!=null && end>start) {
      group.times.push({start,end})
    } else if (observed && settled) {
      group.times.push({start:observed.start,end:observed.end ?? Date.now()})
    } else if (start!=null && !settled && feed.working) {
      group.times.push({start})
    }
    groups.delete(label)
    groups.set(label,group)
  }
  const asking = answer && /想问你[：:]/.test(answer)
  const lastTime = rows.reduce((time,row)=>Math.max(time,row.completedAt ?? 0,row.timestamp ?? 0),0)
  const waiting = feed.working && !retry && ![...groups.values()].some(group=>group.open)
  if (!feed.working && awaitingStart(flow,feed)) return <StageSummary flow={flow}/>
  const status = retry ? '重试中' : failed ? '执行异常' : feed.working ? '执行中' : asking ? '等待选择'
    : current.status==='pending' ? (latest ? '已回复' : '等待回复') : labels[current.status]
  const text = messageText(user)
  const request = visibleRequest(text)
  const http = retry?.httpStatus ?? error?.failure?.retry?.status ??
    (error?.text+' '+(retry?.rawMessage ?? '')).match(/\b[45]\d\d\b/)?.[0]
  const reason:Record<string,string> = {'502':'网关响应异常','503':'服务暂不可用','429':'请求受限','401':'认证失败','504':'网关超时'}
  const entries = [...groups].reverse()
  const nextTitle = pending && !groups.has(pending) ? pending : undefined
  const renderRows = (running:boolean)=>entries.filter(([,group])=>Boolean(group.open && feed.working)===running).map(([label,group])=><div key={label} className="flex items-center gap-2 border-b py-2 last:border-0">
        {group.open && feed.working ? <LoaderCircle aria-hidden className="size-3.5 motion-safe:animate-spin"/> :
          group.bad || group.open ? <CircleDot className="size-3 text-status-warning"/> : <Check className="size-3.5 text-status-success"/>}
        <span className="flex-1">{label || '工具调用'}</span>
        {group.done>0 && <span>{group.done>1 ? group.done+' 项' : ''}已完成</span>}
        {group.bad>0 && <span className="text-chat-warning">{group.bad} 项失败</span>}
        {group.open>0 && <span>{feed.working?'进行中':'未确认'}</span>}
        <Elapsed intervals={group.times} partial={group.times.length<group.done+group.bad+group.open}/>
      </div>)
  const activeRows = renderRows(true)
  const historyRows = renderRows(false)
  return <section data-product-flow="" aria-label="阶段审查" className="my-3 rounded-xl border bg-background text-xs">
    {submissionError && !feed.working && ['pending','revision'].includes(current.status) &&
      <p role="alert" className="p-3 text-destructive">送审失败 · {submissionError}</p>}
    {!project && <StageNav/>}
    <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl bg-muted px-3 py-2">
      <strong>{current.title}</strong>
      <div className="flex items-center gap-2">
        {feed.working && <LoaderCircle aria-hidden className="size-3.5 motion-safe:animate-spin"/>}
        <span role="status">{status}{current.revision ? ' · v'+current.revision : ''}</span>
        {user.timestamp!=null && (feed.working || lastTime>user.timestamp) &&
          <Elapsed intervals={[{start:user.timestamp,end:feed.working?undefined:lastTime}]}/>}
      </div>
    </header>
    <div className="space-y-2 p-3 empty:hidden">
      {activeRows}
      {waiting && <div className="flex items-center gap-2 py-2 text-chat-foreground-strong">
        <LoaderCircle aria-hidden className="size-3.5 motion-safe:animate-spin"/>
        {nextTitle ?? '等待模型回复'}
      </div>}
      {current.index===3 && <BoardLayout key={feed.scope+flow.token+user.id} scope={feed.scope} startedAt={feed.working ? user.timestamp ?? 0 : 0}
        token={flow.token} completed={results.size+calls.length}/>}
      {current.index===3 && historyRows.length>0 ?
        <details><summary className="cursor-pointer py-1 text-muted-foreground">操作记录 · 最近优先</summary>{historyRows}</details>
        : historyRows}
      {(retry || failed) && <div className="space-y-2 text-chat-warning">
        <p>{http ? 'HTTP '+http+' · '+(reason[String(http)] ?? '请求异常') : error?.text || '连接异常'}
          {retry && ' · 正在重试'}{retry?.attempt && ' '+retry.attempt+'/'+(retry.maxAttempts ?? '?')}
          {seconds>0 && ' · '+seconds+' 秒后重试'}</p>
        {feed.working && feed.stop && <Button size="xs" variant="outline" onClick={feed.stop}>停止重试</Button>}
      </div>}
      {!feed.working && (failed || !latest) && request && <Button size="xs" variant="outline"
        disabled={!!draft} onClick={()=>setDraft(request)}>回填原消息，选模型后发送</Button>}

      {current.status==='review' && current.result && <details><summary className="cursor-pointer">阶段成果 · v{current.revision}</summary>
        <p className="whitespace-pre-wrap break-words">{current.result}</p></details>}
    </div>
  </section>
}

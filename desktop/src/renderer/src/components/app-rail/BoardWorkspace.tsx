import { useState } from 'react'
import * as Dialog from 'radix-ui/dialog'
import { Box, ChevronRight, CircleAlert, GitCompareArrows, Package, ShieldCheck, X } from 'lucide-react'
import './board-workspace.css'

export type BoardAudit = { checks: { id: string; state: string; message: string; tool: string; evidence: string[] }[] }
type Version = {
  id: string; version: number; status: string; locks: string[]; diff: string[]
  cost?: { subtotal: number | null; total: number | null; priced: number; unknown: number }
  conflicts: string[]; summary: string; exported?: boolean; audit?: BoardAudit
}
export type BoardHistory = { current: string; versions: Version[] }
const views = [
  { title: '改版差异', icon: GitCompareArrows },
  { title: '工程检查', icon: ShieldCheck },
  { title: '成果交付', icon: Package }
]
const states: Record<string, string> = { failed: '失败', warning: '警告', unverified: '未验证', passed: '通过' }
const priority = Object.keys(states)
const topics: Record<string,string> = {
  requirements: '需求匹配', locks: '锁定约束', schematic: '原理图', parts: '器件选型',
  netlist: '网表一致性', pcb: '板级回读', antenna: '天线区域', spacing: '间距检查',
  usbPair: 'USB 差分走线', copper: '铺铜与回流', simulation: '电路仿真', shell: '外壳尺寸', assembly: '整机装配',
  mapping: '引脚映射', firmware: '固件编译', delivery: '交付条件'
}
function explain(c: BoardAudit['checks'][number]) {
  const match = /^独立 DRC (\d+)，焊盘及走线 (\{.*\})$/.exec(c.message)
  if (c.id !== 'spacing' || !match) return c.message
  try {
    const reasons: Record<string,string> = { INTRA: '器件内部焊盘间距', TRACK_CLEAR: '异网走线间距' }
    const items = Object.entries(JSON.parse(match[2])).map(([key,count]) => (reasons[key] ?? key) + ' ' + count + ' 项')
    return ['独立 DRC 错误 ' + match[1] + ' 项', ...items].join('，')
  } catch { return c.message }
}
const title = (v: Version, current: string) => 'V' + v.version + ' · ' +
  (v.id === current ? '当前' : v.status === 'candidate' ? '候选' : v.status === 'discarded' ? '已放弃' : '历史')

export function BoardWorkspace({ boards, reviews, editable, tracking, change, result }: {
  boards: BoardHistory
  reviews: Record<string, BoardAudit>
  editable?: boolean
  tracking: boolean
  change: (id: string, action: string) => Promise<void>
  result: string
}) {
  const [selected, select] = useState('')
  const [view, setView] = useState(0)
  const [working, setWorking] = useState('')
  const [all, setAll] = useState(false)
  const candidate = boards.versions.find(v => v.status === 'candidate')
  const current = boards.versions.find(v => v.id === boards.current)
  const focus = candidate ?? current
  const v = boards.versions.find(item => item.id === selected) ?? focus
  if (!v || !focus) return null
  const checks = [...((reviews[v.id] ?? v.audit)?.checks ?? [])].sort((a,b) => priority.indexOf(a.state) - priority.indexOf(b.state))
  const concerns = checks.filter(c => c.state !== 'passed')
  const busy = tracking || !!working
  const act = async (action: string) => {
    if (working) return
    setWorking(action)
    try {
      await change(v.id, action)
      if (['accept','discard','restore'].includes(action)) select('')
    } finally { setWorking('') }
  }
  const button = (action: string, label: string, primary = false, disabled = false) =>
    <button type="button" data-primary={primary} disabled={!!working || disabled} onClick={() => void act(action)}>
      {working === action ? '处理中…' : label}
    </button>
  const flagged = (reviews[focus.id] ?? focus.audit)?.checks.filter(c => c.state === 'failed').length
  return <Dialog.Root onOpenChange={open => { if (open) { select(''); setView(candidate ? 0 : 1); setAll(false) } }}>
    <Dialog.Trigger className="mm-board-entry">
      <Box size={17}/><span>组合板 V{focus.version} · {candidate ? '待决定' : '当前版本'}</span>
      <span>{focus.conflicts.length ? focus.conflicts.length + ' 项冲突' : flagged ? flagged + ' 项失败' : '查看详情'}</span>
      <ChevronRight size={15}/>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="mm-board-shade" />
      <Dialog.Content className="mm-board-panel" aria-busy={!!working}>
        <header>
          <div className="mm-row">
            <Dialog.Title className="mm-name">温湿度计 · 组合板</Dialog.Title>
            <Dialog.Close aria-label="关闭版本面板"><X size={16}/></Dialog.Close>
          </div>
          <Dialog.Description>开发版本 · 未获生产资格</Dialog.Description>
          <div className="mm-row">
            <select aria-label="选择组合板版本" value={v.id} disabled={!!working}
              onChange={e => { select(e.target.value); setAll(false) }}>
              {[...boards.versions].reverse().map(item => <option value={item.id} key={item.id}>{title(item, boards.current)}</option>)}
            </select>
            {button('show','查看副本')}
          </div>
        </header>
        <nav aria-label="版本内容">
          {views.map(({title: label,icon: Icon},i) => <button type="button" key={label} aria-pressed={view === i} onClick={() => setView(i)}>
            <Icon size={15}/>{label}
          </button>)}
        </nav>
        <div className="mm-board-body" key={v.id + view}>
          {v.conflicts.map(line => <p key={line} className="mm-conflict" role="alert"><CircleAlert size={15}/>{line}</p>)}
          {view === 0 && <>
            {checks.some(c=>c.state === 'failed') && <button type="button" className="mm-issue" onClick={() => setView(1)}>
              <CircleAlert size={15}/>有检查未通过，查看原因<ChevronRight size={14}/>
            </button>}
            <h3>{v.diff.length ? '本次变更' : '版本概览'}</h3>
            {v.locks.length > 0 && <p>已锁定 {v.locks.join('、')}</p>}
            {v.diff.map(line => <div className="mm-change" key={line}>{line}</div>)}
            <p>{v.summary}</p>
          </>}
          {view === 1 && <>
            <div className="mm-row">
              <h3>{checks.length ? checks.length - concerns.length + ' / ' + checks.length + ' 项通过' : '暂无检查记录'}</h3>
              {button('audit','重新核对证据')}
            </div>
            <p>{reviews[v.id] ? '已重新核对本地文件' : '上次检查记录'} · 优先显示失败、警告和未验证项</p>
            {(all || !concerns.length ? checks : concerns).map(c => <section key={c.id} className="mm-check">
              <div><strong data-state={c.state}>{states[c.state]}</strong> {topics[c.id] ?? c.tool}</div>
              <div>{explain(c)}</div>
              {!!c.evidence.length && <details><summary>证据文件 · {c.tool}</summary>{explain(c) !== c.message && <code>{c.message}</code>}{c.evidence.map(f => <code key={f}>{f}</code>)}</details>}
              {editable && c.id === 'firmware' && c.state === 'failed' && button('repair','从缓存恢复缺失固件',false,busy)}
            </section>)}
            {concerns.length > 0 && concerns.length < checks.length && <button type="button" onClick={() => setAll(!all)}>
              {all ? '收起通过项' : '显示全部检查'}
            </button>}
          </>}
          {view === 2 && <>
            <h3>开发交付包</h3>
            <p>包含工程、物料表、结构、固件与检查记录，不含制造文件。</p>
            {v.cost && <p>{v.cost.subtotal === null ? '暂无报价' : '已报价小计 USD ' + v.cost.subtotal}
              {' · 已报价 ' + v.cost.priced + ' 行 · 待核价 ' + v.cost.unknown + ' 行'}
              {v.cost.total === null && ' · 总价未知'}</p>}
            {editable && <p>在线询价向嘉立创在线库查询阻容规格和封装，向 JLCPCB 查询料号。建议料号单列，不更改工程或下单。</p>}
            <div className="mm-actions">
              {v.exported && button('page','打开三维成果页',true)}
              {v.exported && button('archive','定位 ZIP')}
              {editable && button('export-priced','在线询价并导出',false,busy)}
              {editable && button('export',v.exported ? '重新导出开发包' : '导出成果页和开发包',!v.exported,busy)}
            </div>
            <h3>专业工具</h3>
            <div className="mm-actions">
              {button('inspect-step','检查装配 STEP',false,busy)}
              {editable && button('slice','拓竹本地切片 · 不打印',false,busy)}
            </div>
          </>}
        </div>
        <footer>
          {result && <div role="status">{result}</div>}
          {editable && v.status === 'candidate' ? <div className="mm-actions">
            {button('discard','放弃候选',false,busy)}
            {button('accept','接受为开发版本',true,busy || !!v.conflicts.length)}
          </div> : editable && !candidate && v.status === 'accepted' && v.id !== boards.current ?
            button('restore','恢复此版本',true,busy) : <span>{editable ? title(v,boards.current) : '只讨论模式'}</span>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

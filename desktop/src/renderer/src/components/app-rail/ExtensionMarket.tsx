import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

type Item = { id: string; name: string; version: string; menus?: string[]; publisher?: string; license?: string; description?: string }
type Catalog = { session: string; items: Item[]; installed: Item[]; notice: string }

type Guide = {
  state: 'matches' | 'mismatch' | 'unknown'
  range?: string
  current?: string
  category?: string
  menus: string[]
  readme: string
}

function Installation({ item, disabled, installed, install }: {
  item: Item
  disabled: boolean
  installed: boolean
  install: () => void
}) {
  const [guide, setGuide] = useState<Guide>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  async function toggle() {
    setOpen(!open)
    if (open || guide || loading || !window.makerMind) return
    setLoading(true)
    setError('')
    try {
      setGuide(await window.makerMind('market-detail', { id: item.id, version: item.version }))
    } catch (e) { setError(String(e)) } finally { setLoading(false) }
  }
  return <>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" aria-expanded={open} onClick={() => void toggle()}>
        {open ? '收起说明' : '兼容性与用法'}
      </Button>
      {!installed && <Button size="sm" disabled={disabled || loading || guide?.state === 'mismatch'} onClick={install}>
        安装到当前 EDA 会话
      </Button>}
    </div>
    {guide?.state === 'mismatch' && <p role="alert">当前 EDA {guide.current} 不符合扩展声明 {guide.range}</p>}
    {open && <div className="space-y-2 rounded border p-2">
      {loading && <p role="status">读取版本说明…</p>}
      {error && <p role="alert">{error}</p>}
      {guide && <>
        <p>{guide.category} · 本机 {guide.current || '未知'} · 需要 {guide.range || '未声明'}</p>
        {guide.state !== 'mismatch' && <p>{guide.state === 'matches' ? '符合作者声明的版本范围，功能待实测' : '暂时无法判断兼容性'}</p>}
        {guide.menus.length > 0 && <ul aria-label="作者声明的菜单">
          {guide.menus.map((menu, i) => <li key={i}>{menu}</li>)}
        </ul>}
        <details>
          <summary className="cursor-pointer">作者使用说明</summary>
          <div className="whitespace-pre-wrap">{guide.readme || '作者未提供说明'}</div>
        </details>
      </>}
    </div>}
  </>
}

export function SliceSettings() {
  const [rows, setRows] = useState<{key: string; title: string; file: string}[]>([])
  const [error, setError] = useState('')
  async function load(id?: string) {
    try {
      setError('')
      setRows(await window.makerMind?.('slice-settings', { id }) ?? [])
    } catch (e) { setError(String(e)) }
  }
  return <details onToggle={e => { if (e.currentTarget.open) void load() }}>
    <summary className="cursor-pointer py-2 font-medium">拓竹 Studio · 本地切片设置</summary>
    <p>选择本机程序和三份导出的 JSON。配置完成后，在组合板版本中切片上下壳，仅生成 3MF 文件。</p>
    {rows.map(row => <div className="my-1 break-all" key={row.key}>
      <Button size="sm" variant="outline" onClick={() => void load(row.key)}>{row.title}</Button> {row.file || '未配置'}
    </div>)}
    {error && <p role="alert">{error}</p>}
  </details>
}

export function ExtensionMarket({ revision }: { revision: number }) {
  const [data, setData] = useState<Catalog>()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [page, setPage] = useState(0)
  const [local, setLocal] = useState(false)
  useEffect(() => {
    let active = true
    setPage(0)
    setBusy(true)
    void window.makerMind?.('market-list', { refresh: revision > 0 })
      .then(value => { if (active) setData(value) })
      .catch(error => { if (active) setMessage(String(error)) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [revision])
  async function load(item: Item) {
    if (!window.makerMind || busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await window.makerMind('market-install', {
        id: item.id, version: item.version, session: data?.session
      })
      setMessage(item.name + ' · ' + result.status)
      setData(await window.makerMind('market-list', { refresh: false }))
    } catch (e) {
      setMessage(String(e))
    } finally {
      setBusy(false)
    }
  }
  const items = (local ? data?.installed : data?.items) ?? []
  const visible = items.filter(item => [item.name, item.publisher, item.description, item.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const pageSize = 20
  const pages = Math.ceil(visible.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  return <section aria-label="嘉立创扩展广场" className="space-y-2">
    <p>扩展在嘉立创编辑器内运行。安装前请核对发布者与许可，安装不会自动开放外部交互。</p>
    <div className="my-2 flex flex-wrap gap-1">
      <Button size="sm" variant={local ? 'outline' : 'default'} onClick={() => { setLocal(false); setPage(0) }}>扩展目录 {data?.items.length}</Button>
      <Button size="sm" variant={local ? 'default' : 'outline'} onClick={() => { setLocal(true); setPage(0) }}>会话已识别 {data?.installed.length}</Button>
      {busy && <p role="status">正在读取扩展或等待安装回读…</p>}
    </div>
    <input aria-label="搜索嘉立创扩展" className="w-full rounded border bg-transparent p-2" placeholder="搜索名称、功能或发布者" value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
    {data && !data.session && <p>请先连接嘉立创 EDA 会话，再刷新安装。</p>}
    {data?.notice && <p role="alert">{data.notice}</p>}
    {message && <p role="status">{message}</p>}
    {pages > 0 && <nav aria-label="扩展分页" className="flex flex-wrap items-center gap-2">
      <span>匹配 {visible.length} 项 · 第 {current + 1}/{pages} 页</span>
      {pages > 1 && <>
        <Button size="sm" variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>上一页</Button>
        <Button size="sm" variant="outline" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</Button>
      </>}
    </nav>}
    <div className="divide-y">
      {visible.slice(current * pageSize, (current + 1) * pageSize).map(item => {
        const found = data?.installed.find(x => x.id === item.id)
        return <article key={item.id} className="space-y-1 py-3 break-all">
          <strong>{item.name} · {item.version}</strong>
          {!local && <><p>{item.publisher} · {item.license}</p><p>{item.description}</p></>}
          {!local && <Installation key={item.version + ':' + revision} item={item} installed={!!found}
            disabled={busy || !data?.session} install={() => void load(item)} />}
          {found && <>
            <p>会话已识别 {found.version} · 功能待实测</p>
            {found.version !== item.version && <p>版本不同，请在嘉立创扩展管理中选择是否升级。</p>}
            {found.menus?.length ? <ul aria-label="编辑器菜单">
              {found.menus.map((menu, i) => <li key={i}>打开 {menu}</li>)}
            </ul> : <p>请查看编辑器扩展管理中的使用说明</p>}
          </>}
        </article>
      })}
      {!busy && !visible.length && <p>当前列表无匹配项</p>}
    </div>
  </section>
}

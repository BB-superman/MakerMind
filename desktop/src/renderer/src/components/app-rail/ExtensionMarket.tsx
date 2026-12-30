import { useState } from 'react'
import { Button } from '@/components/ui/button'

type Item = { id: string; name: string; version: string; menus?: string[]; publisher?: string; license?: string; description?: string }
type Catalog = { session: string; items: Item[]; installed: Item[]; notice: string }

function SliceSettings() {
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

export function ExtensionMarket() {
  const [data, setData] = useState<Catalog>()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [local, setLocal] = useState(false)
  async function load(item?: Item) {
    if (!window.makerMind || busy) return
    setBusy(true)
    setMessage('')
    try {
      if (item) {
        const result = await window.makerMind('market-install', {
          id: item.id, version: item.version, session: data?.session
        })
        setMessage(item.name + ' · ' + result.status)
      }
      setData(await window.makerMind('market-list', { refresh: !item }))
    } catch (e) {
      setMessage(String(e))
    } finally {
      setBusy(false)
    }
  }
  const items = (local ? data?.installed : data?.items) ?? []
  const visible = items.filter(item => [item.name, item.publisher, item.description, item.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <><SliceSettings /><details onToggle={e => { if (e.currentTarget.open && !data) void load() }}>
    <summary className="cursor-pointer py-2 font-medium">嘉立创扩展广场</summary>
    <p>扩展在嘉立创编辑器内运行。安装前请核对发布者与许可，安装不会自动开放外部交互。</p>
    <div className="my-2 flex flex-wrap gap-1">
      <Button size="sm" variant={local ? 'outline' : 'default'} onClick={() => setLocal(false)}>广场首页 {data?.items.length}</Button>
      <Button size="sm" variant={local ? 'default' : 'outline'} onClick={() => setLocal(true)}>会话已识别 {data?.installed.length}</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void load()}>{busy ? '处理中…' : '刷新'}</Button>
    </div>
    <input aria-label="搜索嘉立创扩展" className="w-full rounded border bg-transparent p-2" placeholder="搜索名称、功能或发布者" value={query} onChange={e => setQuery(e.target.value)} />
    {data && !data.session && <p>请先连接嘉立创 EDA 会话，再刷新安装。</p>}
    {data?.notice && <p role="alert">{data.notice}</p>}
    {message && <p role="status">{message}</p>}
    <div className="max-h-96 overflow-y-auto">
      {visible.map(item => {
        const found = data?.installed.find(x => x.id === item.id)
        return <article key={item.id} className="space-y-1 border-b py-3 break-words">
          <strong>{item.name} · {item.version}</strong>
          {!local && <><p>{item.publisher} · {item.license}</p><p>{item.description}</p></>}
          {found ? <p>会话已识别 {found.version} · {found.menus?.join('、') || '请查看编辑器扩展管理中的使用说明'}</p> :
            <Button size="sm" disabled={busy || !data?.session} onClick={() => void load(item)}>安装到当前 EDA 会话</Button>}
        </article>
      })}
      {!busy && !visible.length && <p>当前列表无匹配项</p>}
    </div>
  </details></>
}

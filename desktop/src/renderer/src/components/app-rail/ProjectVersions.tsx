import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

type Version = {id:string; at:number; label:string; files?:number; stage:string}
type Listing = {projectId:string; token:string; versions:Version[]}
type Props = {revision:number; path?:string; uuid?:string}

export function ProjectVersions({revision,path,uuid}:Props) {
  const [data,setData]=useState<Listing>()
  const [label,setLabel]=useState('')
  const [selected,setSelected]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [refresh,reload]=useState(0)
  useEffect(()=>{
    let current=true
    setSelected('')
    setData(undefined)
    setNotice('')
    if(!uuid && !path)return
    void window.makerMind?.('project-versions',{action:'list',path,uuid})
      .then(rows=>{if(current)setData(rows)})
      .catch(error=>{if(current)setNotice(String(error))})
    return ()=>{current=false}
  },[path,uuid,revision,refresh])
  async function run(action:string,id?:string){
    if(!data||busy)return
    setBusy(true)
    setNotice('')
    try{
      const result=await window.makerMind?.('project-versions',{
        action,path,uuid,projectId:data.projectId,token:data.token,label,id
      })
      if(action==='diff'){
        setSelected(id!)
        setNotice(result.text)
      }else{
        setLabel('')
        reload(n=>n+1)
      }
    }catch(error){setNotice(String(error))}
    finally{setBusy(false)}
  }
  return <>
    {data && <div className="space-y-2">
      <input aria-label="版本名称" className="w-full rounded border bg-background px-2 py-1.5"
        placeholder="版本名称（可选）" value={label} maxLength={64} onChange={e=>setLabel(e.target.value)}/>
      <Button className="w-full" size="sm" disabled={busy} onClick={()=>void run('save')}>保存当前版本</Button>
    </div>}
    {busy && <p role="status">正在核对工程文件…</p>}
    {!selected && notice && <p className="break-words">{notice}</p>}
    {data?.versions.map(row=><article key={row.id} className="space-y-1.5 rounded border p-2">
      <strong className="break-words">{row.label}</strong>
      <p className="text-muted-foreground">{new Date(row.at).toLocaleString()} · {row.files===undefined?'阶段记录':row.files+' 个文件'}</p>
      {row.files!==undefined && <p>{row.stage}</p>}
      {selected!==row.id ? <Button size="sm" variant="outline" disabled={busy} onClick={()=>void run('diff',row.id)}>查看差异</Button> :
        <>
          <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{notice}</p>
          <p>回退前自动保存当前版本，保留主对话。</p>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" disabled={busy} onClick={()=>void run('restore',row.id)}>
              {row.files===undefined?'回到此阶段':'回退到此版本'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setSelected('');setNotice('')}}>取消</Button>
          </div>
        </>}
    </article>)}
  </>
}

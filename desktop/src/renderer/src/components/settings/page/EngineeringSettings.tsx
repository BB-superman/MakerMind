import {useState} from 'react'
import {updatePreferences,usePreferences} from '@/lib/mm-preferences'
import {SettingsGroup} from '../section-layout/SettingsGroup'
import {SettingsRow} from '../form-controls/SettingsFormControls'

export function EngineeringSettings(){
  const prefs=usePreferences()
  const [error,setError]=useState('')
  function row(key:keyof typeof prefs,label:string,choices:Record<string,string>){
    return <SettingsRow label={label} control={
      <select aria-label={label} className="rounded-md border bg-background px-2 py-1 text-sm text-foreground"
        value={prefs[key]} onChange={event=>{
          setError('')
          void updatePreferences(key,event.target.value).catch(e=>setError(String(e)))
        }}>
        {Object.entries(choices).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    }/>
  }
  return <>
    {error && <p role="alert">{error}</p>}
    <SettingsGroup title="工作流程">
      {row('intensity','阶段默认强度',{quick:'快速',standard:'标准',deep:'冗余'})}
      {row('snapshot','保存工程版本',{approval:'阶段通过时自动保存',manual:'仅手动保存'})}
      {row('units','元器件报价批量',{1:'1 台',5:'5 台',10:'10 台',50:'50 台',100:'100 台',500:'500 台'})}
    </SettingsGroup>
    <SettingsGroup title="设计树与装配查看">
      {row('filenames','文件名称',{both:'中文说明和文件名',label:'优先中文说明',original:'原始文件名'})}
      {row('camera','打开装配体时的视角',{angled:'斜视',front:'正视',top:'俯视'})}
      {row('zoom','滚轮缩放速度',{0.5:'慢',1:'标准',2:'快'})}
    </SettingsGroup>
    <SettingsGroup title="打印件切片预检">
      {row('nozzle','喷嘴直径',{0.25:'0.25 mm',0.4:'0.4 mm',0.6:'0.6 mm',0.8:'0.8 mm'})}
      {row('layer','层高',{0.1:'0.1 mm',0.15:'0.15 mm',0.2:'0.2 mm',0.3:'0.3 mm'})}
      {row('infill','填充率',{10:'10%',15:'15%',20:'20%',30:'30%',50:'50%',100:'100%'})}
    </SettingsGroup>
  </>
}

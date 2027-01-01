import {useSyncExternalStore} from 'react'

type Preferences={
  intensity:'quick'|'standard'|'deep'
  snapshot:'approval'|'manual'
  filenames:'both'|'label'|'original'
  camera:'angled'|'top'|'front'
  zoom:number
  units:number
  layer:number
  infill:number
  nozzle:number
}
let value:Preferences={intensity:'standard',snapshot:'approval',filenames:'both',camera:'angled',zoom:1,units:1,layer:0.2,infill:15,nozzle:0.4}
const listeners=new Set<()=>void>()
let loaded=false
function subscribe(fn:()=>void){
  listeners.add(fn)
  if(!loaded && window.makerMind){
    loaded=true
    void updatePreferences().catch(()=>{loaded=false})
  }
  return ()=>{listeners.delete(fn)}
}
let generation=0
export async function updatePreferences(key?:keyof Preferences,next?:string){
  const request=++generation
  const data=await window.makerMind?.('engineering-settings',{key,next})
  if(!data)throw Error('未能读取工程设置')
  if(request===generation){
    value=data
    listeners.forEach(fn=>fn())
  }
}
export function usePreferences(){
  return useSyncExternalStore(subscribe,()=>value)
}

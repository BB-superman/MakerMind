import {chat} from './model.mjs'

const expected='gpt-6.3-astra'
const present=s=>typeof s==='string'&&s.trim().length>0

// Single fresh context per review. Deliberately bypass the interactive model pool,
// conversation history, tool planning and automatic retries.
export async function requestEngineeringReview(cfg,{system,text,images=[],signal}){
  signal?.throwIfAborted()
  const url=URL.canParse(cfg?.base)?new URL(cfg.base):null
  const host=url?.hostname.replace(/\.$/,'')
  const local=/^(127\.|0\.0\.0\.0$|\[::(?:1|ffff:7f[0-9a-f]{2}:[0-9a-f]+)?\]$)|(?:^|\.)localhost$/i.test(host)
  if(cfg?.name!=='gpt_pro'||cfg.model!==expected||cfg.enabled===false||
     url?.protocol!=='https:'||local||
     !present(cfg.key))
    throw Error('独立工程审查需要已启用的 gpt_pro / gpt-6.3-astra 云端 HTTPS 配置')
  if(!present(system)||!present(text))throw Error('缺少独立审查指令或工程数据')
  if(!Array.isArray(images)||images.some(s=>typeof s!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(s)))
    throw Error('审查视图必须是内嵌 PNG 数据')
  const content=images.length?[{type:'text',text},...images.map(url=>({type:'image_url',image_url:{url}}))]:text
  const res=await chat(cfg,{messages:[{role:'system',content:system},{role:'user',content}]},signal)
  const result=await res.json()
  const choice=result?.choices?.[0]
  if(result?.model!==expected)throw Error('审查接口未返回指定模型 gpt-6.3-astra')
  if(!present(choice?.message?.content)||choice.message.refusal||choice.finish_reason&&choice.finish_reason!=='stop')
    throw Error('独立工程审查未返回完整文本')
  return {model:result.model,usage:result.usage??null,text:choice.message.content}
}

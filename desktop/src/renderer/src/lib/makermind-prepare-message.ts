export type Intensity = 'quick' | 'standard' | 'deep'
export type StageChoice = { title:string; finish:(level?:Intensity)=>void }
const pickers = new Map<string,(choice:StageChoice)=>void>()

export function registerStagePicker(scope:string, show:(choice:StageChoice)=>void) {
  pickers.set(scope,show)
  return () => {
    if (pickers.get(scope)===show) pickers.delete(scope)
  }
}

export function chooseIntensity(scope:string,title:string) {
  const show=pickers.get(scope)
  if (!show) throw Error('请打开项目主对话选择执行强度')
  return new Promise<Intensity | undefined>(finish=>show({title,finish}))
}

export async function stageContext(scope:string,text:string,intensity?:Intensity) {
  const result = await window.makerMind?.('chat-session',{scope,action:'preview-product',text,intensity})
  return result?.instruction ? '\n\n<makermind-stage>\n'+result.instruction+'\n</makermind-stage>' : ''
}

export function visibleRequest(text:string) {
  return text.replace(/\n\n<makermind-stage>\n[\s\S]*?<\/makermind-stage>\s*$/, '')
}

export async function prepareMakerMindMessage(draftScopeKey: string, text: string, intensity?:Intensity) {
  if (!window.makerMind) throw new Error('MakerMind 本地服务不可用')
  const id = await window.makerMind('chat-prepare', { scope: draftScopeKey, text, intensity })
  if (typeof id !== 'string') throw new Error('请求标识无效')
  // The local gateway removes Unicode tags before forwarding native chat history.
  return String.fromCodePoint(0xe0001, ...Array.from(id, (c) => 0xe0000 + c.charCodeAt(0)), 0xe007f)
}

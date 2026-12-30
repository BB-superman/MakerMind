import {onlineManifest,onlineStageCode} from './online-write.mjs'
import {verifyOnlineAssembly} from './online-assembly.mjs'
import {EasyEdaCliAdapter} from './eda.mjs'

export async function generateOnline(exe,list,{signal,progress,checkpoint}){
  const items=onlineManifest(list)
  const adapter=new EasyEdaCliAdapter(exe)
  let id,uuid
  async function open(){
    signal.throwIfAborted()
    const previous=await adapter.listSessions()
    const session=await adapter.run(exe,['open','--headless','--mode','online'],90000)
    if(!session?.sessionId||previous.some(s=>s.sessionId===session.sessionId))throw Error('无法取得独立会话')
    const rows=await adapter.listSessions()
    if(!rows.some(s=>s.sessionId===session.sessionId&&s.headless&&s.mode==='ONLINE'&&s.status==='alive'))
      throw Error('独立在线会话未就绪')
    id=session.sessionId
    if(!(await adapter.waitForOnlineAccount(id,25000)).loggedIn)throw Error('请先登录嘉立创 EDA')
  }
  async function invoke(code,args={}){
    signal.throwIfAborted()
    return adapter.run(exe,['invoke','--session',id,'--timeout','150000','--args',JSON.stringify(args),'--code',code],165000)
  }
  async function close(){
    await adapter.run(exe,['session','close','--session',id,'--destroy'],30000)
    if((await adapter.listSessions()).some(s=>s.sessionId===id&&s.status==='alive'))throw Error('写入会话仍在运行')
    id=''
  }
  const bind=async()=>invoke(`
    const {uuid}=__CLI__.args
    if(!await eda.dmt_Project.openProject(uuid)||!await eda.dmt_Project.waitForReady(uuid,60000)||
       (await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error('无法核对新工程')
    return true`,{uuid})
  let writing=false
  try{
    progress('matching','正在重新核对选定器件')
    await open()
    if(!await invoke(onlineStageCode,{items,stage:'inspect'}))throw Error('器件核验未通过')
    signal.throwIfAborted()
    progress('creating','正在新建独立云端工程')
    checkpoint({name:list.name,sessionId:id,stage:'creating'})
    writing=true
    uuid=await invoke('return await eda.dmt_Project.createProject(__CLI__.args.name)',{name:list.name})
    if(typeof uuid!=='string'||!uuid)throw Error('创建结果不明确，请核对工作区')
    checkpoint({name:list.name,sessionId:id,uuid,stage:'created'})
    await bind()
    await invoke(`
      const boards=await eda.dmt_Board.getAllBoardsInfo()
      if(!Array.isArray(boards)||(await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==__CLI__.args.uuid)throw Error('无法核对板卡')
      if(!boards.length&&!await eda.dmt_Board.createBoard())throw Error('无法创建板卡')
      return true`,{uuid})
    for(const [stage,message] of [['schematic','正在放置真实器件并核对原理图网络'],['pcb','正在导入 PCB 并放置器件']]){
      progress(stage,message)
      const result=await invoke(onlineStageCode,{items,uuid,stage})
      if(result?.count!==items.length)throw Error('写入结果不完整')
      checkpoint({name:list.name,sessionId:id,uuid,stage})
    }
    progress('verifying','正在独立重开云端工程并核对焊盘')
    await close()
    writing=false
    await open()
    await bind()
    adapter.windows=[id]
    adapter.select(id)
    adapter.current={project:list.name,uuid}
    const graph=await adapter.projectGraph()
    const selected=Object.fromEntries(items.map(x=>[x.ref,x]))
    const report=verifyOnlineAssembly(graph,{uuid,parts:list.parts,selected})
    if(!report.matched)throw Error(report.issues.join('，'))
    return {uuid,projectName:list.name,path:'',message:'已重开核对 '+report.evidence.length+' 个网络端点。PCB 尚未布线，未通过制造验收。',report}
  }finally{
    if(id&&!writing)await close().catch(()=>{})
  }
}

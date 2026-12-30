import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {PlanRunner} from './plan-runner.mjs'
import {RequirementsStore} from './requirements.mjs'
import {RequirementWorkflow,requirementOperations} from './requirement-workflow.mjs'

test('thermometer revision restores required enclosure and detects locked position drift after restart',async t=>{
  const root=mkdtempSync(join(tmpdir(),'mm-temperature-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const projectId='workspace:meter'
  const ctx={kind:'existing',uuid:'meter',projectId,projectVersion:'meter',path:''}
  const store=new RequirementsStore(join(root,'meta'))
  const pcb=[{ref:'DS1',name:'OLED',x:100,y:200},{ref:'J1',name:'USB Type-C',x:20,y:50}]
  const open=()=>new PlanRunner({root,requirements:store,current:()=>ctx,
    inspect:async()=>({uuid:'meter',pcbs:[{components:pcb}]})})
  let runner=open()
  const trace=[]
  const flow=new RequirementWorkflow({store,current:()=>ctx,key:()=>projectId,
    audit:{append:async entry=>trace.push(entry.type)},
    notify:(draft,record)=>runner.make(record,draft.projectVersion)})
  async function change(text){
    const record=store.get(projectId)
    const operations=requirementOperations(text,record)
    const draft=flow.propose({projectId,operations,baseVersion:record.version})
    assert.equal(store.get(projectId).version,record.version)
    return flow.confirm({id:draft.id,confirmed:true},false)
  }
  const first=store.initialize(projectId,'桌面温湿度计','桌面温湿度计，USB 供电，OLED 显示，SHT30 传感器，不需要联网','meter')
  const sensor=first.items.find(i=>i.text.includes('SHT30'))
  const original=runner.make(first,'meter')
  runner.command(projectId,{planId:original.planId,action:'omit',taskId:'enclosure'})
  await change('锁定屏幕和 USB')
  async function run(){
    const p=runner.get(projectId)
    p.status='执行中'
    await runner.run(p)
    return p.tasks.find(task=>task.taskId==='requirements')
  }
  assert.equal((await run()).status,'已完成')
  runner=open()
  const revised=await change('在右侧增加一个按键，用于切换摄氏度和华氏度。')
  assert.deepEqual(revised.items.find(i=>i.id===sensor.id),sensor)
  const p=runner.get(projectId)
  assert.equal(p.lockBaselines.length,2)
  assert.equal(p.tasks.find(t=>t.taskId==='enclosure').optional,false)
  assert.deepEqual(p.omitted,[])
  assert.ok(p.tasks.find(t=>t.taskId==='integration').dependencies.includes('enclosure'))
  assert.ok(p.impact.includes('保留传感器 SHT30'))
  assert.ok(p.impact.includes('外壳右侧开孔'))
  assert.ok(p.impact.includes('固件检测按键并切换温标'))
  assert.throws(()=>runner.command(projectId,{planId:p.planId,taskId:'enclosure',action:'omit'}),/安全检查/)
  for(const [component,target] of [[pcb[0],'屏幕'],[pcb[1],'USB']]){
    component.x++
    runner=open()
    const step=await run()
    assert.equal(step.status,'已阻塞')
    assert.ok(step.message.includes(target)&&step.message.includes('基线'))
    component.x--
  }
  assert.equal((await run()).status,'已完成')
  assert.equal(runner.get(projectId).status,'已阻塞')
  assert.deepEqual(trace,['requirements.applied','requirements.applied'])
})

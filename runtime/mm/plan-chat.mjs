export function handlePlanMessage({text,mode,plans,record,version}){
 const command=text.trim().match(/^(确认并开始|确认执行开发计划|开始开发|查看需求影响|暂停一下|暂停开发|继续开发|取消这次修改|取消开发|重试开发|当前做到哪一步了|查看开发计划|制定开发计划)[？?。]?$/)?.[1]
 if(!command)return
 const id=record.projectId
 let p=plans.get(id)
 const read=/^(当前|查看)/.test(command)
 const allowed=mode==="auto"
 if(command==="制定开发计划"&&allowed)p=plans.make(record,version)
 if(!p)return allowed?"当前工程还没有开发计划。":"只讨论模式下未执行操作，当前工程还没有开发计划。"
 if(p.projectVersion!==version||p.requirementsVersion!==record.version)return "工程版本或需求已变化，请重新制定开发计划。"
 const lines=[]
 if(!read&&!allowed)lines.push("只讨论模式下未执行任务操作。")
 const start=/^(确认|开始)/.test(command)
 if(allowed&&(start||/^(暂停|取消|继续|重试)/.test(command))){
  const action=command.startsWith("暂停")?"pause":command.startsWith("取消")?"cancel":"start"
  const valid=start?p.status==="等待确认":action==="pause"?p.status==="执行中":action==="cancel"?!["已完成","已取消"].includes(p.status):["已暂停","已取消","已失败","已阻塞"].includes(p.status)
  if(valid)p=plans.command(id,{planId:p.planId,action})
  else lines.push("当前状态不适用此操作，计划保持不变。")
 }
 const done=p.tasks.filter(t=>t.status==="已完成").length
 lines.push("开发计划"+p.status+"，已完成 "+done+" / "+p.tasks.length+" 项。")
 const running=p.tasks.find(t=>t.status==="执行中")
 if(running)lines.push("正在执行「"+running.title+"」。"+(p.status==="执行中"?"":"当前工具结束后停止调度。"))
 if(p.status==="已取消")lines.push("已保留任务证据。可发送“继续开发”重新核对并恢复。")
 if(p.message)lines.push(p.message)
 const failed=p.tasks.find(t=>t.status==="已失败")||p.tasks.find(t=>t.status==="已阻塞")
 if(failed&&["已失败","已阻塞"].includes(p.status))lines.push(failed.title+" · "+(failed.message||failed.reason||failed.status))
 if(["查看开发计划","制定开发计划","查看需求影响"].includes(command)){
  if(p.impact?.length)lines.push("需求影响",...p.impact)
  if(p.acceptance)lines.push("验收条件 · "+p.acceptance)
  if(p.changes){
   for(const [label,key] of [["新增","added"],["需重做","changed"],["沿用证据，执行时复核","retained"],["移除","removed"]]){
    if(p.changes[key]?.length)lines.push(label+" · "+p.changes[key].join("、"))
   }
  }
  if(command!=="查看需求影响")lines.push(...p.tasks.map((t,i)=>(i+1)+". "+t.title+" · "+t.status))
  if(allowed&&p.status==="等待确认")lines.push("确认后发送“确认并开始”执行当前计划。")
 }
 return lines.join("\n")
}

export function sendPlanReply(res,body,turn){
 const base={id:"chatcmpl-"+turn.requestId,model:body.model,created:Math.floor(Date.now()/1000)}
 const message={role:"assistant",content:turn.planReply}
 if(body.stream===true){
  res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8"})
  for(const [delta,finish_reason] of [[message,null],[{},"stop"]]){
   const chunk={...base,object:"chat.completion.chunk",choices:[{index:0,delta,finish_reason}]}
   res.write("data: "+JSON.stringify(chunk)+"\n\n")
  }
  res.end("data: [DONE]\n\n")
 }else{
  res.writeHead(200,{"Content-Type":"application/json"})
  res.end(JSON.stringify({...base,object:"chat.completion",choices:[{index:0,message,finish_reason:"stop"}]}))
 }
}

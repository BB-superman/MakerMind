// Native schematic coordinates: upper-left origin for each frame, Y increases up.
function intersects(a,b,gap=0){
  return a.x < b.x+b.w+gap && b.x < a.x+a.w+gap &&
    a.y > b.y-b.h-gap && b.y > a.y-a.h-gap
}

export function sectionArtwork({sections,sheet,titleBlock}){
  const frames=[],labels=[]
  for(const box of [sheet,titleBlock,...sections]){
    if(!box || ![box.x,box.y,box.w,box.h].every(Number.isFinite) || box.w<=0 || box.h<=0)
      throw Error('请提供实测图纸、图签和模块尺寸')
  }
  for(const [index,section] of sections.entries()){
    const {x,y,w,h,title,summary}=section
    if(!title?.trim() || !summary?.trim() || h<70)throw Error('请补齐分区标题、说明与电路空间')
    if(x<sheet.x || x+w>sheet.x+sheet.w || y>sheet.y || y-h<sheet.y-sheet.h ||
       intersects(section,titleBlock) || frames.some(frame=>intersects(frame,section,15)))
      throw Error(title+' 超出图纸、占用图签或分区间距不足 15')
    frames.push({x,y,w,h})
    const number=String(index+1).padStart(2,'0')
    for(const [value,offset,size,bold] of [[number+'   '+title,19,13,true],[summary,40,8,false]]){
      const width=Array.from(value).reduce((sum,c)=>sum+(c.charCodeAt(0)>255?1:0.6)*size,0)
      if(width>w-30 || /[\r\n]/.test(value))throw Error(title+' 标题或说明过长')
      labels.push({x:x+15,y:y-offset,value,size,bold,color:bold?'#125167':'#41586C'})
    }
  }
  return {frames,labels}
}

export function sectionEdit(layout){
  const art=sectionArtwork(layout)
  return `{
    const {frames,labels}=${JSON.stringify(art)}
    const rectangles=eda.sch_PrimitiveRectangle
    const texts=eda.sch_PrimitiveText
    const existingFrames=await rectangles.getAll()
    const existingLabels=await texts.getAll()
    for(const {x,y,w,h} of frames){
      if(existingFrames.some(r=>r.topLeftX===x && r.topLeftY===y && r.width===w && r.height===h))continue
      await guard()
      const result=await rectangles.create(x,y,w,h,0,0,'#568B94',null,1)
      if(!result?.primitiveId)throw Error('分区边框写入失败')
    }
    for(const {x,y,value,size,bold,color} of labels){
      const previous=existingLabels.find(t=>t.x===x && t.y===y)
      if(previous){
        if(previous.content!==value || previous.fontSize!==size || previous.textColor!==color || previous.bold!==bold)
          throw Error('分区标注位置已占用，请核对 '+value)
        continue
      }
      await guard()
      const result=await texts.create(x,y,value,0,color,null,size,bold,false,false,2)
      if(!result?.primitiveId)throw Error('分区标题写入失败 '+value)
    }
  }`
}

// Keep local routing intact: translation is the only transform applied to a module.
export function composeSheet(modules,sheet,titleBlock){
  if(!modules.length)throw Error('缺少电路模块')
  const sections=[]
  const plan={P:[],W:[],G:[],T:[],pins:[],layout:{sheet,titleBlock,sections}}
  const occupied=[titleBlock]
  const refs=new Set()
  for(const {title,summary,bounds,plan:source} of modules){
    const {minX,maxX,minY,maxY}=bounds
    if(![minX,maxX,minY,maxY].every(Number.isFinite)||minX>=maxX||minY>=maxY)
      throw Error(title+' 缺少有效包围盒')
    const w=Math.ceil((maxX-minX+40)/5)*5
    const h=Math.ceil((maxY-minY+80)/5)*5
    const xs=[sheet.x,...occupied.map(r=>r.x+r.w+15)].sort((a,b)=>a-b)
    const ys=[sheet.y,...occupied.map(r=>r.y-r.h-15)].sort((a,b)=>b-a)
    let frame
    for(const y of ys){
      for(const x of xs){
        const candidate={x,y,w,h,title,summary}
        if(x+w<=sheet.x+sheet.w && y-h>=sheet.y-sheet.h &&
           !occupied.some(other=>intersects(candidate,other,15))){
          frame=candidate
          break
        }
      }
      if(frame)break
    }
    if(!frame)throw Object.assign(Error(title+' 放不下，请调整分组或纸幅'),{code:'SHEET_FULL'})
    sections.push(frame)
    occupied.push(frame)
    const dx=frame.x+20-minX,dy=frame.y-60-maxY
    function point(x,y){
      if(!Number.isFinite(x)||!Number.isFinite(y)||x<minX||x>maxX||y<minY||y>maxY)
        throw Error(title+' 图元超出申报范围 '+[x,y])
      return [x+dx,y+dy]
    }
    for(const part of source.P){
      if(refs.has(part.d))throw Error('重复位号 '+part.d)
      refs.add(part.d)
      const [x,y]=point(part.x,part.y)
      plan.P.push({...part,x,y})
    }
    for(const [ref,pin,net,x,y] of source.pins)
      plan.pins.push([ref,pin,net,...point(x,y)])
    for(const [net,path] of source.W){
      const shifted=[]
      for(let i=0;i<path.length;i+=2)shifted.push(...point(path[i],path[i+1]))
      plan.W.push([net,shifted])
    }
    for(const [x,y] of source.G??[])plan.G.push(point(x,y))
    for(const [x,y,label] of source.T??[])plan.T.push([...point(x,y),label])
  }
  sectionArtwork(plan.layout)
  return plan
}

export function auditSections(layout,snapshot){
  const {frames,labels}=sectionArtwork(layout)
  const {rects,texts}=snapshot.result
  const problems=[]
  for(const {x,y,w,h} of frames){
    const matches=rects.filter(r=>r.topLeftX===x && r.topLeftY===y && r.width===w && r.height===h)
    if(matches.length!==1 || matches[0].color!=='#568B94' || matches[0].lineWidth!==1)
      problems.push({kind:'frame',x,y})
  }
  for(const {x,y,value,size,color,bold} of labels){
    const matches=texts.filter(t=>t.x===x && t.y===y)
    if(matches.length!==1 || matches[0].content!==value || matches[0].fontSize!==size ||
       matches[0].bold!==bold || matches[0].textColor!==color || matches[0].rotation!==0)
      problems.push({kind:'label',x,y,value})
  }
  return problems
}

// Keep signal-flow order. Compare contiguous groups across measured paper formats.
export function composeSheets(modules,formats){
  if(!modules.length || !formats.length)throw Error('缺少模块或可用纸幅')
  const refs=new Set()
  const nets=modules.map(({plan})=>{
    for(const part of plan.P){
      if(refs.has(part.d))throw Error('跨页重复位号 '+part.d)
      refs.add(part.d)
    }
    return new Set(plan.pins.map(pin=>pin[2]).filter(net=>net && net!=='-'))
  })
  const cuts=nets.map((_,i)=>{
    const left=new Set(nets.slice(0,i).flatMap(set=>[...set]))
    const right=new Set(nets.slice(i).flatMap(set=>[...set]))
    return [...left].filter(net=>right.has(net))
  })
  const sizes=formats.map(({sheet,titleBlock})=>{
    sectionArtwork({sections:[],sheet,titleBlock})
    return sheet.w*sheet.h
  })
  const smallest=Math.min(...sizes)
  const best=[{cost:0,pages:[]}]
  for(let end=1;end<=modules.length;end++){
    for(let start=end-1;start>=0;start--){
      const group=modules.slice(start,end)
      for(const [index,{sheet,titleBlock}] of formats.entries()){
        let plan
        try{plan=composeSheet(group,sheet,titleBlock)}
        catch(error){
          if(error.code==='SHEET_FULL')continue
          throw error
        }
        const sections=plan.layout.sections
        const large=sections.some(box=>box.w*box.h>sizes[index]*0.55)
        const array=group.some(module=>module.repeatCount>=12)
        // Penalize extra pages, oversize paper, congested groups and split signals.
        // Prefer A2 or smaller when available in native schematic units.
        const oversize=sizes[index]>2338*1653 && smallest<=2338*1653
        const cost=best[start].cost+3+Math.sqrt(sizes[index]/smallest)
          +Math.min(4,cuts[start].length*0.2)
          +(group.length>1 && (array || large)?5:0)
          +(oversize?8:0)
        if(best[end] && best[end].cost<=cost)continue
        const reason=group.length>1?'相邻功能合页':array?'重复阵列':large?'大幅模块':'按可用空间分组'
        const page={plan,reason,sharedNets:cuts[start]}
        best[end]={cost,pages:[...best[start].pages,page]}
      }
    }
    if(!best[end])throw Error(modules[end-1].title+' 超出可用纸幅，请补充更大图框或调整布局')
  }
  return best.at(-1).pages
}

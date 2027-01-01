import {transform} from './trial-placement.mjs'

// Use current, rotated body envelopes in mil. Resolve both axes before checking gaps.
const anchors={
  left:[0,0],right:[0,2],bottom:[1,1],top:[1,3],
  centerX:[0],centerY:[1]
}
function coordinate(part,key){
  const [axis,index]=anchors[key]
  return index===undefined?(part.box[axis]+part.box[axis+2])/2:part.box[index]
}
function gap(a,b){
  return Math.hypot(Math.max(0,a[0]-b[2],b[0]-a[2]),Math.max(0,a[1]-b[3],b[1]-a[3]))
}

export function alignParts(board,{movable,groups,window,keepouts,bodyGap,maxShift=40,snap=4}){
  if(!Array.isArray(keepouts)||window?.length!==4||!window.every(Number.isFinite)||
    !(bodyGap>=0&&snap>=0&&maxShift>=snap))throw Error('请核对板内窗口、禁布区和移动范围')
  const parts=new Map(board.parts.map(p=>[p.ref,p]))
  const moves=[]
  for(const ref of new Set(movable)){
    const part=parts.get(ref)
    if(!part||part.locked)throw Error('缺少器件或已锁定 '+ref)
    const delta=[0,0],matches=[]
    for(const group of groups.filter(g=>g.refs.includes(ref))){
      const peers=group.refs.filter(r=>r!==ref&&!movable.includes(r)).map(r=>parts.get(r))
      if(!peers.length||peers.some(p=>!p))throw Error('需提供固定的对齐参照 '+ref)
      for(const axis of [0,1]){
        const keys=(group.keys??Object.keys(anchors)).filter(k=>anchors[k][0]===axis)
        const candidates=[]
        for(const key of keys){
          for(const peer of peers){
            const shift=coordinate(peer,key)-coordinate(part,key)
            if(Math.abs(shift)>(group.keys?maxShift:snap))continue
            const support=peers.filter(q=>Math.abs(coordinate(q,key)-coordinate(peer,key))<0.01).length
            candidates.push({key,shift,support,anchor:peer.ref})
          }
        }
        candidates.sort((a,b)=>b.support-a.support||Math.abs(a.shift)-Math.abs(b.shift))
        const best=candidates[0]
        if(!best)continue
        if(matches.some(m=>anchors[m.key][0]===axis&&Math.abs(m.shift-best.shift)>0.01))
          throw Error('对齐约束冲突 '+ref)
        matches.push(best)
        delta[axis]=best.shift
      }
    }
    const [dx,dy]=delta
    if(!dx&&!dy)continue
    if(Math.hypot(dx,dy)>maxShift)throw Error('超出试移范围 '+ref)
    const moved=transform(part,part,dx,dy,0)
    parts.set(ref,moved)
    moves.push({ref,dx,dy,x:moved.x,y:moved.y,matches})
  }
  for(const {ref} of moves){
    const box=parts.get(ref).box
    if(box[0]<window[0]||box[1]<window[1]||box[2]>window[2]||box[3]>window[3]||
      keepouts.some(q=>gap(q,box)<=bodyGap)||
      [...parts.values()].some(q=>q.ref!==ref&&gap(q.box,box)<=bodyGap))
      throw Error('对齐后空间不足 '+ref)
  }
  return moves
}

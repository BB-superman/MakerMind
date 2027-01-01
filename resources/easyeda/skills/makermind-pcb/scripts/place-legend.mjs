// Conservative text envelopes in mil, center aligned on one assembly side.
export function placeLegend(board,{window,holes,keepouts=[],fontSize=30,lineWidth=5,gap=7}){
  const [left,bottom,right,top]=window
  const circle=([x,y],d)=>[x-d/2,y-d/2,x+d/2,y+d/2]
  const obstacles=[...board.parts,...board.pads].map(p=>p.box).concat(
    board.vias.map(v=>circle(v.a,v.width)),holes.map(h=>circle(h.a,h.diameter)),keepouts)
  const overlaps=(box,other)=>box[0]<other[2]+gap&&box[2]>other[0]-gap&&box[1]<other[3]+gap&&box[3]>other[1]-gap
  const labels=[],missing=[]
  const pending=board.parts.map(({ref,box:[l,b,r,t]})=>{
    const cx=(l+r)/2,cy=(t+b)/2
    const options=[]
    for(const rotation of [0,90]){
      let w=(ref.length*fontSize*.79+lineWidth)/2,h=(fontSize+lineWidth)/2
      if(rotation)[w,h]=[h,w]
      for(let offset=gap+1;offset<=120;offset+=8){
        for(const shift of [0,12,-12,24,-24,36,-36,48,-48]){
          const positions=[[cx+shift,t+h+offset],[cx+shift,b-h-offset],[l-w-offset,cy+shift],[r+w+offset,cy+shift]]
          for(const [side,[x,y]] of positions.entries()){
            const box=[x-w,y-h,x+w,y+h]
            if(box[0]<left||box[2]>right||box[1]<bottom||box[3]>top||obstacles.some(q=>overlaps(box,q)))continue
            const score=offset+Math.abs(shift)*.8+(rotation?12:0)+(side<2?0:3)
            options.push({ref,side,score,box,x,y,rotation})
          }
        }
      }
    }
    return {ref,options}
  })
  pending.sort((a,b)=>a.options.length-b.options.length)
  for(const {ref,options} of pending){
    let best,lowest=Infinity
    for(const option of options){
      if(labels.some(p=>overlaps(option.box,p.box)))continue
      const aligned=labels.some(p=>p.rotation===option.rotation&&p.side===option.side&&
        Math.hypot(p.x-option.x,p.y-option.y)<250&&
        Math.abs(option.side<2?p.y-option.y:p.x-option.x)<1)
      const cost=option.score-(aligned?14:0)
      if(cost<lowest){lowest=cost;best=option}
    }
    if(best)labels.push(best)
    else missing.push(ref)
  }
  return {labels,missing,fontSize,lineWidth}
}

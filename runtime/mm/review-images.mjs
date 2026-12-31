import {crc32,deflateSync} from 'node:zlib'

// Truecolour scanlines, filter 0. No Electron renderer or native canvas needed.
function png(w,h,rows){
  function chunk(type,data){
    const out=Buffer.alloc(data.length+12)
    out.writeUInt32BE(data.length)
    out.write(type,4)
    data.copy(out,8)
    out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4)
    return out
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(w); header.writeUInt32BE(h,4)
  header[8]=8; header[9]=2
  return 'data:image/png;base64,'+Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows,{level:3})),chunk('IEND',Buffer.alloc(0))
  ]).toString('base64')
}

// Three-bit rows for legible reference labels on small components.
const glyphs='75557 26227 71747 71717 55711 74717 74757 71111 75757 75717 25755 65656 34443 65556 74647 74644 34553 55755 72227 11152 55655 44447 57755 57775 25552 65644 25553 65655 34216 72222 55557 55552 55775 55255 55222 71247'.split(' ')
const ring=r=>Array.isArray(r)&&r.length>=3&&r.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))
const onLayer=(p,l)=>p.layers?.includes(l)??(p.throughHole||p.layer===12||(p.layer??1)===l)
const palette={1:0xe57751,2:0x59aefe}

function render(board,name){
  const layer=name==='back'||name==='bottomCopper'?2:1
  const placement=name==='placement', routing=name==='routing', copper=name.endsWith('Copper')
  const mirror=layer===2
  const scale=1024/Math.max(board.width,board.height)
  const width=Math.ceil(board.width*scale)+64, height=Math.ceil(board.height*scale)+80
  const stride=width*3+1, rows=Buffer.alloc(height*stride)
  const X=x=>32+(mirror?board.width-x:x)*scale, Y=y=>48+y*scale
  function span(y,x0,x1,color){
    if(y<0||y>=height)return
    const end=Math.min(width,Math.ceil(x1))
    for(let x=Math.max(0,Math.floor(x0));x<end;x++){
      const i=y*stride+1+x*3
      rows[i]=color>>16;rows[i+1]=color>>8;rows[i+2]=color
    }
  }
  function label(str,x,y,size,color){
    for(const ch of str.toUpperCase()){
      const bits=glyphs['0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(ch)]
      if(bits)for(let r=0;r<5;r++)for(let c=0;c<3;c++)if(bits[r]&(4>>c))
        for(let i=0;i<size;i++)span(Math.round(y)+r*size+i,x+c*size,x+(c+1)*size,color)
      x+=4*size
    }
  }
  function polygon(rings,color){
    const edges=[]
    let first=height,last=0
    for(const path of rings){
      let [a,b]=path.at(-1)
      for(const [x,y] of path){
        if(y!==b)edges.push([X(a),Y(b),Y(y),(X(x)-X(a))/(Y(y)-Y(b))])
        first=Math.min(first,Y(y));last=Math.max(last,Y(y))
        a=x;b=y
      }
    }
    // Even-odd fill leaves all cut-outs transparent.
    for(let i=Math.max(0,Math.floor(first));i<Math.min(height,last);i++){
      const y=i+.5, xs=[]
      for(const [x,a,b,k] of edges)if((a>y)!==(b>y))xs.push(x+(y-a)*k)
      xs.sort((a,b)=>a-b)
      for(let j=1;j<xs.length;j+=2)span(i,xs[j-1],xs[j],color)
    }
  }
  function dot(p,d,color){
    const r=d*scale/2,x=X(p.x),y=Y(p.y)
    for(let i=Math.max(0,Math.floor(y-r));i<=Math.min(height-1,y+r);i++){
      const dx=Math.sqrt(r*r-(i+.5-y)**2)
      if(dx>0)span(i,x-dx,x+dx,color)
    }
  }
  function body(p,color){
    if(p.shape==='circle')return dot(p,p.width??p.diameter,color)
    const a=(p.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
    polygon([[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const x=u*p.width/2,y=v*p.height/2
      return [p.x+x*c-y*s,p.y+x*s+y*c]
    })],color)
  }
  function segment([x,y],[u,v],w,color){
    body({x:(x+u)/2,y:(y+v)/2,width:Math.hypot(u-x,v-y),height:w,
      angle:Math.atan2(v-y,u-x)*180/Math.PI},color)
    dot({x,y},w,color);dot({x:u,y:v},w,color)
  }
  // Match measure-copper.py drill_shape: rotate the slot axis in board
  // coordinates before applying the back-view mirror.
  function drill(p){
    const w=p.drill,h=p.drillHeight??p.drill_h??w,color=0x060812
    if(![w,h].every(d=>Number.isFinite(d)&&d>0)||(p.drill_h!=null&&p.drill_h!==h))
      throw Error('Invalid drill or slot dimensions')
    if(w===h)return dot(p,w,color)
    const a=(p.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
    const u=Math.max(w-h,0)/2,v=Math.max(h-w,0)/2
    const dx=u*c-v*s,dy=u*s+v*c
    segment([p.x-dx,p.y-dy],[p.x+dx,p.y+dy],Math.min(w,h),color)
  }
  const side=p=>onLayer(p,layer)||((placement||routing)&&onLayer(p,2))
  const drilledSide=p=>p.layers==null||side(p)
  for(let i=0;i<height;i++)span(i,0,width,0x0a1220)
  const outline=board.outline?.outer??board.outline
  polygon([ring(outline)?outline:[[0,0],[board.width,0],[board.width,board.height],[0,board.height]],
    ...(board.outline?.holes??[]).filter(ring)],0x163846)
  const pours=(board.pours??[]).filter(p=>p.layer===layer&&p.filled===true&&ring(p.outer)&&(p.holes??[]).every(ring))
  if(!routing&&!placement)for(const p of pours)polygon([p.outer,...p.holes??[]],layer===1?0xb97438:0x366fa4)
  if(!placement)for(const t of board.tracks??[])if(side(t)){
    const pts=t.points??[[t.x1,t.y1],[t.x2,t.y2]]
    for(let i=1;i<pts.length;i++)segment(pts[i-1],pts[i],t.width,palette[t.layer??1])
  }
  const parts=copper||routing?[]:(board.parts??[]).filter(side)
  for(const p of parts)body(p,p.layer===2?0x304d8a:0x317269)
  const pads=(board.pads??[]).filter(p=>p.drill>0?drilledSide(p):side(p))
  const vias=(board.vias??[]).filter(drilledSide)
  for(const p of pads)body(p,0xf3c34d)
  for(const p of vias)dot(p,p.diameter??p.width,0xe1ad56)
  for(const p of parts){
    const size=Math.max(1,Math.min(4,Math.floor(Math.max(p.width,p.height)*scale/(4*p.ref.length))))
    const x=Math.round(X(p.x)-size*(2*p.ref.length-.5)),y=Y(p.y)-size*2.5
    label(p.ref,x+1,y+1,size,0x000000);label(p.ref,x,y,size,0xffffff)
  }
  // Remove material last so neither labels nor filled copper obscure a hole.
  for(const p of board.holes??[])drill(p)
  for(const list of [pads,vias])for(const p of list)if(p.drill>0)drill(p)
  for(const path of (board.outline?.holes??[]).filter(ring))polygon([path],0x0a1220)
  label(name+(copper&&!pours.length?' NO FILL':''),10,10,width<250?1:3,0xffffff)
  return png(width,height,rows)
}

// Geometry projection only. No connectivity or manufacturing verdict.
export async function renderReviewImages(board){
  if(![board.width,board.height].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid board dimensions')
  return Object.fromEntries(['front','back','placement','routing','topCopper','bottomCopper']
    .map(name=>[name,render(board,name)]))
}

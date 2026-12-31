/* Adapted from zsy-smu/easyeda-pcb-design scripts/plan_board_routes.py:98-119
   1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c
MIT License

Copyright (c) 2026 zsy-smu and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
export function spanningTree(pads,reverse=false,seed=new Set()){
 const key=p=>JSON.stringify([p.id,p.ref,p.pin,p.x,p.y,p.layer])
 const nodes=pads.map(pad=>({pad,key:key(pad)})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
 if(reverse)nodes.reverse()
 const edges=[]
 const roots=nodes.filter(n=>seed.has(n.pad))
 let root=roots.length?roots.shift():nodes.shift()
 const remaining=new Map(nodes.filter(n=>!seed.has(n.pad)).map(n=>[n,null]))
 const layers=p=>p.layers??[p.layer]
 const earlier=(a,b)=>!b||a.d<b.d||a.d===b.d&&(a.change<b.change||
  a.change===b.change&&(a.from.key<b.from.key||a.from.key===b.from.key&&a.to.key<b.to.key))
 while(remaining.size){
  let best
  for(const [to,prev] of remaining){
   const a=root.pad,b=to.pad
   const edge={from:root,to,d:Math.hypot(a.x-b.x,a.y-b.y),
    change:Number(!layers(a).some(l=>l!=null&&layers(b).includes(l)))}
   const choice=earlier(edge,prev)?edge:prev
   remaining.set(to,choice)
   if(earlier(choice,best))best=choice
  }
  if(roots.length){root=roots.shift();continue}
  edges.push({start:best.from.pad,end:best.to.pad})
  root=best.to
  remaining.delete(root)
 }
 return edges
}

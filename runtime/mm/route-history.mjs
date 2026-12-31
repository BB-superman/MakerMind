/* Adapted from zsy-smu/easyeda-pcb-design scripts/adaptive_search.py:12-51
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

// Local to one routeTree call. Collect blocked cells per leg and only learn
// from failures. A straight-line projection is used only without search data.
export function routeHistory(grid=.25){
  const step=4*grid, hits=new Map()
  const key=(x,y,layer)=>layer+':'+Math.round(x/step)+','+Math.round(y/step)
  let failures=0
  function record(net,start,end){
    const blocked=new Set()
    function reject(x,y,layer){
      if(blocked.size<1024)blocked.add(key(x,y,layer))
    }
    function miss(){
      if(!blocked.size){
        const count=Math.min(1024,Math.max(1,Math.ceil(Math.hypot(start.x-end.x,start.y-end.y)*2/step)))
        for(let i=0;i<=count;i++){
          const t=i/count
          reject(start.x+t*(end.x-start.x),start.y+t*(end.y-start.y),t<.5?start.layer:end.layer)
        }
      }
      failures++
      for(const cell of blocked){
        if(!hits.has(cell))hits.set(cell,new Set())
        hits.get(cell).add(net)
      }
    }
    return {reject,miss}
  }
  function penalty(net,x,y,layer){
    if(!hits.size)return 0
    const owners=hits.get(key(x,y,layer))
    // Path cost multiplies this factor by actual segment length in mm.
    return owners?Math.min(.8,.22*failures)*Math.min(2,owners.size-Number(owners.has(net))):0
  }
  return {record,penalty,stats:()=>({failures,cells:hits.size})}
}

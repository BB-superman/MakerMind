import {readCcSwitchDatabase} from '../runtime/mm/cc-switch.mjs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {renderReviewImages} from '../runtime/mm/review-images.mjs'
import {requestEngineeringReview} from '../runtime/mm/review-provider.mjs'
import {reviewEngineeringDesign} from '../runtime/mm/engineering-review.mjs'
import {reviewCycle} from '../runtime/mm/review-cycle.mjs'
import {scoringReference} from '../runtime/mm/board-evaluation.mjs'
const cfg=readCcSwitchDatabase(join(homedir(),'.cc-switch','cc-switch.db')).entries.find(
 c=>c.name==='gpt_pro'&&c.model==='gpt-6.3-astra'&&c.enabled!==false&&c.base.startsWith('https://'))
const parts=[3,9].map((x,i)=>({ref:'R'+(i+1),x,y:4,width:3,height:1.5,layer:1,angle:0}))
const pads=parts.flatMap(({x,y,ref},i)=>[-1,1].map((offset,j)=>({x:x+offset,y,ref,pin:j+1,net:['VIN','OUT','GND'][i+j],width:.8,height:.8,layer:1})))
const board={width:12,height:8,parts,pads,tracks:[{x1:4,y1:4,x2:8,y2:4,net:'OUT',width:.25,layer:1}],pours:[],vias:[]}
if(process.argv.includes('--review')){
 board.revision='synthetic-divider-1'
 board.tracks.push({...board.tracks[0],x2:4})
 for(const p of parts)Object.assign(p,{footprint:'synthetic',value:'10k'})
 const rules={layers:2,maxDiagonalMm:3,minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.2,minDrill:.2,minAnnular:.1,
  locks:[],planes:{},access:[],alignmentGroups:[],thermalPairs:[],highSpeed:[],differentialPairs:[],supplies:[]}
 const run=process.argv.includes('--cycle')?reviewCycle:reviewEngineeringDesign
 const result=await run({cfg,board,checkpointDir:'local-data/r5-cycles',reference:scoringReference(board,rules),stage:'prePour',
  schematic:'VIN -- R1 10k -- OUT -- R2 10k -- GND',
  references:['F011 路径合并和简化','H4.3 布线与通道'],cacheDir:'local-data/r5-cache',signal:AbortSignal.timeout(240000)})
 console.log(JSON.stringify(result))
}else{
const images=await renderReviewImages(board)
const response=await requestEngineeringReview(cfg,{system:'独立 PCB 图片识别，请只返回 JSON。',
 text:'按图片读取正面器件位号列表 refs 和顶层铜面图是否标记 NO FILL 的布尔值 noFill。',images:[images.front,images.topCopper],signal:AbortSignal.timeout(60000)})
console.log(JSON.stringify(response))
}

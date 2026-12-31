import test from 'node:test'
import assert from 'node:assert/strict'
import {rateEngineering,weightsV3} from './evaluation-v3.mjs'
import {comparePcb} from './pcb-loop.mjs'
const a={ref:'C1',pin:1},b={ref:'U1',pin:1}
const pins=[a,b]
const loop={net:'VIN',returnNet:'GND',powerPins:pins,returnPins:pins.map(p=>({...p,pin:2}))}
function rate(d,visual,post=false,trace){
 const metrics=Object.fromEntries(Object.keys(weightsV3).filter(k=>k!=='services').map(k=>[k,100]))
 const board={pads:pins.map((p,i)=>({...p,x:i*d,y:0,net:'VIN'}))}
 const rules={criticalPairs:[{a,b,maxDistance:5}],engineering:{electrical:{loops:[loop]}}}
 return rateEngineering({metrics:{...metrics,visual},missing:[],blockers:[],notApplicable:[],gatesPassed:true,
  fingerprint:'f',stage:'placement'},{board,rules,post,proof:{rows:[trace]}})
}
test('V3 service degradation loses to a closer placement even with higher numeric score',()=>{
 const near=rate(1,0),far=rate(1.1,100)
 assert.equal(near.totalWeight,100)
 assert(far.score>near.score)
 assert(comparePcb({rating:near},{rating:far})<0)
 assert(!rate(6,100).passed)
})
test('copper trace requires complete matched power and return terminals',()=>{
 const trace={...loop,connected:true,complete:true,pathMm:2,returnMm:3,copperIds:['pour1']}
 assert(rate(1,100,true,trace).passed)
 for(const t of [undefined,{...trace,returnPins:[]},{...trace,connected:false},{...trace,copperIds:[]}]){
  assert(!rate(1,100,true,t).passed)
 }
})

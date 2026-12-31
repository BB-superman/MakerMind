import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {evaluateBoard,geometryDigest,fingerprintOf} from './board-evaluation.mjs'
import {issueDelta,mayAdopt} from './pcb-repair.mjs'
import {reviewEngineeringDesign} from './engineering-review.mjs'
import {verifyReviewFinding} from './review-findings.mjs'
import {preservesFilterDistances} from './placement-search.mjs'

// No model-proposed code or coordinates are executed. Only the original
// deterministic candidate pool and exact zero-segment removal are available.
function *trials(board,repairs,candidates){
 const nets=new Set(repairs.filter(r=>r.code==='zeroLength').map(r=>r.net))
 if(nets.size){
  const tracks=board.tracks.filter(t=>!nets.has(t.net)||t.locked||t.x1!==t.x2||t.y1!==t.y2)
  if(tracks.length!==board.tracks.length)yield {action:'removeZero',board:{...board,tracks}}
 }
 for(const c of candidates)if(c.board&&c.rating?.passed)
  yield {action:'candidate',id:c.id,board:c.board}
}
function protectedObjects(board,refs){
 return ['parts','pads','holes','tracks','vias'].map(key=>(board[key]??[])
  .filter(p=>p.locked||refs.has(p.ref)||refs.has(p.id)||refs.has(p.net)).map(fingerprintOf).sort())
}
export async function reviewCycle({candidates=[],checkpointDir,...input}){
 const {reference,stage='postPour',signal}=input
 const rules=reference.rules
 const rate=board=>evaluateBoard({board,reference,stage,evidence:input.evidence})
 const dir=join(checkpointDir,'review-'+randomUUID())
 await mkdir(dir,{recursive:true})
 const history=[],seen=new Set()
 let board=input.board,previous=input.previous,rating=rate(board)
 for(let round=0;;round++){
  signal?.throwIfAborted()
  const review=await reviewEngineeringDesign({...input,board,previous})
  const row={review,attempts:[]}
  history.push(row)
  seen.add(review.digest)
  await writeFile(join(dir,round+'.json'),JSON.stringify({board,review,reference}))
  const finish=async status=>{
   const result={status,dir,history,digest:review.digest,productionEligible:false}
   await writeFile(join(dir,'summary.json'),JSON.stringify(result))
   return {...result,board,rating}
  }
  if(!review.repairs?.length||round>=3||stage==='final')return finish(review.status)
  const protect=new Set(review.repairs.flatMap(r=>r.protect))
  const stamp=fingerprintOf(protectedObjects(board,protect))
  let selected
  for(const trial of trials(board,review.repairs,candidates)){
   signal?.throwIfAborted()
   const next=trial.board,digest=geometryDigest(next)
   if(seen.has(digest))continue
   seen.add(digest)
   const attempt={action:trial.action,id:trial.id,digest,accepted:false}
   row.attempts.push(attempt)
   if(stamp!==fingerprintOf(protectedObjects(next,protect))||
      !preservesFilterDistances(board,next,rules.criticalPairs??[])){
    attempt.reason='protected';continue
   }
   const checked=rate(next)
   const delta=issueDelta(rating.issues,checked.issues)
   if(!checked.passed||!mayAdopt({rating,board},{rating:checked,board:next},delta)){
    attempt.reason='regression-or-no-gain';continue
   }
   const resolved=review.repairs.every(f=>verifyReviewFinding(f,{board:next,rules,rating:checked,reference}).status==='contradicted')
   if(!resolved){attempt.reason='not-resolved';continue}
   selected={board:next,rating:checked}
   attempt.accepted=true
   break
  }
  if(!selected)return finish(review.status)
  previous=board
  ;({board,rating}=selected)
 }
}

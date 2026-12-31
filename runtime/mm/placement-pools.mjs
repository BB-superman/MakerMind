// Guarded search adapted from zsy-smu/anneal_board_placement.py.
// See placement-NOTICES.md. Route probes use only MakerMind's own router.
import {routePolicy} from './route-policy.mjs'
import {routeTree} from './route-tree.mjs'
import {findPath} from './path-search.mjs'
import {refinePlacement} from './placement-refine.mjs'

function probe(board,rules,signal){
  const policy=routePolicy(board,rules)
  const jobs=policy.jobs.sort((a,b)=>b.priority-a.priority||a.net.localeCompare(b.net,'en'))
    .filter(j=>j.pads.length<=6&&Number.isFinite(j.width)&&j.width>0).slice(0,3)
  const cap=Math.min(512,rules.maxExpanded??512)
  const result=routeTree({...board,tracks:[],vias:[]},
    {...policy,jobs,rules:{...policy.rules,maxExpanded:cap}},findPath,{ripLimit:0,signal})
  return {nets:jobs.map(j=>j.net),failed:result.failures.map(f=>f.net),
    expanded:result.expanded,length:result.lengthMm,vias:result.board.vias.length}
}

// Share one move budget. The screened pool may cross a local cost barrier,
// but cannot evict a cheaper baseline or lose any previously routed test net.
export function guardedRefinement(board,rules,options){
  const {limit,signal,protect}=options
  const baseline=refinePlacement(board,rules,{...options,limit:Math.ceil(limit/2)})
  if(baseline.attempts>=limit||!baseline.attempts)
    return {...baseline,pools:{selected:'baseline',reason:'budget-or-no-moves'}}
  const screened=refinePlacement(board,rules,{...options,limit:limit-baseline.attempts,anneal:true})
  const pools={baselineCost:baseline.cost,screenedCost:screened.cost,selected:'baseline'}
  if(screened.cost>=baseline.cost)pools.reason='cost'
  else if(!protect(baseline.board,screened.board))pools.reason='critical-distance'
  else{
    pools.baseline=probe(baseline.board,rules,signal)
    pools.screened=probe(screened.board,rules,signal)
    const {baseline:a,screened:b}=pools
    if(!b.nets.length||b.failed.length===b.nets.length)pools.reason='no-route-evidence'
    else if(b.failed.some(n=>!a.failed.includes(n)))pools.reason='lost-net'
    else if(a.nets.length&&a.failed.length===b.failed.length&&
      (b.vias>a.vias||b.length>a.length+1e-7))pools.reason='route-regression'
    else pools.selected='screened'
  }
  return {...(pools.selected==='screened'?screened:baseline),
    attempts:baseline.attempts+screened.attempts,pools}
}

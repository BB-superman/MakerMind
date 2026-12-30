import {placeC3} from "./c3-placement.mjs";
import {generatePlacements} from "./placement-search.mjs";

export const candidateIds=Object.freeze(["compact","electrical","channel","balanced"]);

// Compare on one fixed outline. Never enlarge the board to resolve an infeasible lock.
export function generateCandidates(design,geometry,options={}){
  if(Array.isArray(design.parts)&&Array.isArray(design.pads))return generatePlacements(design,geometry,options);
  const {locked={},side="right",signal}=options;
  const board={...design.board,width:Math.min(1600,design.board.width),height:Math.min(1350,design.board.height)};
  return candidateIds.map(id=>{
    signal?.throwIfAborted();
    const result=placeC3({...design,board},geometry,{locked:structuredClone(locked),side,strategy:id});
    return {id,board:{...board},...result};
  });
}

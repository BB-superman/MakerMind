import {generatePlacements} from "./placement-search.mjs";

export function generateCandidates(board,rules,options={}) {
  options.signal?.throwIfAborted();
  if (!Array.isArray(board?.parts) || !Array.isArray(board.pads))
    throw Error("布局需要真实器件与焊盘几何");
  return generatePlacements(board,rules,options);
}

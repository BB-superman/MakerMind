import {scoreLayout} from "./layout-score.mjs";
import {boardQuality} from "./c3-tools.mjs";
export function qualityC3(board,place,plane=false){
  return boardQuality(board,{place,plane,groups:[["C2","C3","C4"],["C5","C6"],["R1","R2"],["R3","R4"],["R9","R10"],["R11","R12"]]});
}
export async function scoreNativeC3(board,dir,poses={},plane=false){
  const place={},footprints=board.footprints.map(({ref,rect:r})=>{
    place[ref]=[(r.x1+r.x2)/2,(r.y1+r.y2)/2];
    return {ref,pads:board.pads.filter(p=>p.ref===ref).map((p,i)=>({
      num:p.num+"#"+i,net:p.net,layer:p.layer,hole:p.hole,shape:"RECT",angle:0,
      width:p.w,height:p.h,boardAt:[p.x,p.y]}))};
  });
  const tracks=board.tracks.filter(t=>t.x1!==t.x2||t.y1!==t.y2).map(t=>({
    net:t.net,width:t.width,layer:t.layer,points:[[t.x1,t.y1],[t.x2,t.y2]]}));
  const vias=board.vias.map(v=>({net:v.net,at:[v.x,v.y],diameter:v.width,drill:v.hole}));
  const quality=qualityC3(board,poses,plane);
  return scoreLayout({name:"C3Climate",pcb:{place,tracks,vias}},{footprints},dir,undefined,quality);
}

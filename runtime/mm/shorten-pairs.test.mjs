import test from "node:test";
import assert from "node:assert/strict";
import {shortenPairs,climateUsb} from "../../resources/easyeda/skills/makermind-hardware/scripts/whole-board.mjs";

const net="USB_DM",points=[[0,0],[0,40],[80,40],[80,10]];
const tracks=points.slice(1).map(([x2,y2],i)=>({net,layer:1,x1:points[i][0],y1:points[i][1],x2,y2,width:10}));
const pads=[points[0],points.at(-1)].map(([x,y])=>({x,y,w:10,h:10,layer:1,net}));
const geo={pads,tracks,pours:[],vias:[]};
const text=['{"type":"DOCHEAD"}||{"docType":"PCB"}|',...tracks.map((t,i)=>
  JSON.stringify({type:"LINE",id:String(i)})+"||"+JSON.stringify({netName:net,layerId:1,width:10,
    startX:t.x1,startY:t.y1,endX:t.x2,endY:t.y2,locked:false})+"|")].join("\r\n");
test("shortening preserves anchors, width and original line endings",()=>{
  const r=shortenPairs(text,geo,[net]);
  assert.deepEqual(r.edits[0].anchors,[points[0],points.at(-1)]);
  assert.ok(r.edits[0].afterMil<r.edits[0].beforeMil);
  assert.equal(r.text.match(/"width":10/g).length,2);
  assert.equal(r.text.match(/\r\n/g).length,3);
});
test("locks, unrelated pads and pours prevent unsafe shortcuts",()=>{
  const locked=text.replace('"locked":false','"locked":true');
  assert.equal(shortenPairs(locked,geo,[net]).text,locked);
  const blocker={...pads[0],net:"other",x:40,y:5};
  assert.equal(shortenPairs(text,{...geo,pads:[...pads,blocker]},[net]).text,text);
  assert.throws(()=>shortenPairs(text,{...geo,pours:[{}]},[net]),/铺铜/);
});
test("measured C3 pair remains asymmetric despite near equal total lengths",()=>{
  const leg=(mm,vias)=>({tracks:1,mm,vias});
  const r=climateUsb({byNet:{DP:leg(28.14835,2),DN:leg(31.06535,0),
    USB_DP:leg(5.26538,2),USB_DM:leg(2.28742,0)}});
  assert.ok(Math.abs(r.deltaMm)<0.062&&r.maxStageDeltaMm>2.97);
  assert.equal(r.state,"warning");
});

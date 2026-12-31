import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {recipePcbInput,runRecipePcb,requireExplicitRoute,selectedGeometry,reviewRecipeRoute} from "./recipe-pcb-loop.mjs";
import {transformPart} from "./placement-transform.mjs";
import {WishService} from "./wish.mjs";
import {buildCarrier} from "./carrier.mjs";

function sample(t){
  const checkpointDir=mkdtempSync(join(tmpdir(),"mm-loop-test-"));
  t.after(()=>rmSync(checkpointDir,{recursive:true,force:true}));
  const design={name:"Synthetic",parts:["J1","J2"].map((id,i)=>({id,value:i?"OUT":"IN",footprint:"HDR"})),
    powers:{},board:{width:500,height:300,layers:2},
    pcb:{place:{J1:[100,100,0],J2:[400,100,0]}}};
  const geometry={units:{pcb:"mil"},footprints:design.parts.map(({id},i)=>({
    ref:id,matingDirection:"vertical",matingHeightMm:8,bbox:{x1:-20,x2:20,y1:-20,y2:20},
    pads:[{num:"1",net:"SIG",width:25,height:20,layer:1,at:[0,0],shape:"RECT",boardAt:[100+300*i,100]}]
  }))};
  return {design,geometry,checkpointDir};
}

test("official mil rotation, noncentral body, drill and original net widths survive H4 input",t=>{
  const {design,geometry}=sample(t);
  design.pcb.place.J1=[100,100,90];
  design.pcb.rules={trackWidth:12,clearance:11};
  design.nets={SIG:{class:"signal"}};
  design.netClasses={signal:{width:13}};
  design.pcb.tracks=[{layer:1,net:"SIG",width:13,points:[[100,110],[200,110],[200,100]]}];
  design.pcb.vias=[{at:[200,100],net:"SIG",diameter:26,drill:12}];
  const fp=geometry.footprints[0];
  fp.bbox.x2=40;
  Object.assign(fp.pads[0],{at:[10,0],boardAt:[100,110],angle:30,hole:12,drill_h:15,layer:12});
  const before=structuredClone({design,geometry});
  const {board,rules}=recipePcbInput(design,geometry);
  assert.deepEqual({design,geometry},before);
  assert.equal(board.parts[0].y,2.794);
  assert.equal(board.parts[0].width,1.524);
  assert.equal(board.pads[0].angle,120);
  assert.equal(board.pads[0].drill,.3048);
  assert.equal(board.pads[0].drillHeight,.381);
  assert.equal(board.pads[0].layer,1);
  assert.deepEqual(board.pads[0].layers,[1,2]);
  assert.equal(board.tracks.length,2);
  assert.equal(board.vias[0].diameter,.6604);
  assert.deepEqual(rules.fixedSize,{width:12.7,height:7.62});
  assert.equal(rules.locks[0].y,board.parts[0].y);
  assert.equal(rules.minClearance,.2794);
  assert.equal(rules.minWidth,.3048);
  assert.equal(rules.minWidthByNet.SIG,.3302);
});

test("missing insertion data stays unresolved through the adapter",async t=>{
  const input=sample(t);
  delete input.geometry.footprints[0].matingDirection;
  const {info}=await runRecipePcb(input);
  assert.equal(info.status,"diagnostic");
  assert.ok(JSON.parse(readFileSync(info.evidence)).issues.some(i=>i.code==="insertion"&&i.ref==="J1"));
});

test("actual synthetic H7 loop routes fixed explicit copper through the adapter",async t=>{
  const input=sample(t);
  const {route,info}=await runRecipePcb(input);
  assert.equal(info.status,"explicit",JSON.stringify(info));
  assert.ok(route.tracks.some(p=>p.net==="SIG"));
  assert.equal(info.nativeVerified,false);
  assert.equal(info.productionEligible,false);
  assert.ok(JSON.parse(readFileSync(info.evidence)).rating.passed);
});

test("review the actual writer input and reject a later unreviewed retry",async t=>{
  const input=sample(t);
  const loop=await runRecipePcb(input);
  const {design,geometry}=loop.selected;
  Object.assign(design.pcb,loop.route);
  design.sch={nets:{SIG:["J1.1","J2.1"]}};
  const cfg={name:"gpt_pro",model:"gpt-6.3-astra",key:"test",base:"https://review.invalid"};
  const calls=t.mock.method(globalThis,"fetch",async(url,{body})=>{
    const data=JSON.parse(JSON.parse(body).messages[1].content[0].text);
    assert.equal(data.requirements,"connect");
    assert.ok(data.tracks.length);
    const content=JSON.stringify({findings:[],limitations:[]});
    return Response.json({model:cfg.model,choices:[{message:{content}}]});
  });
  const options={cfg,requirements:"connect",recipe:"test"};
  const result=await reviewRecipeRoute(loop,design,geometry,options);
  assert.equal(result.status,"reviewed");
  assert.equal(calls.mock.callCount(),5);
  design.pcb.tracks=[];
  await assert.rejects(reviewRecipeRoute(loop,design,geometry,{...options,cfg:null}),{code:"MM_REVIEW_PENDING"});
  assert.equal(loop.info.review.status,"incomplete");
  assert.notEqual(loop.info.review.digest,result.digest);
});

test("reconstruct an off-centre rotated footprint without moving the port",t=>{
  const {design,geometry}=sample(t);
  design.parts[1].id="R1";
  design.pcb.place.R1=design.pcb.place.J2;
  delete design.pcb.place.J2;
  const fp=geometry.footprints[1];
  fp.ref="R1";
  fp.bbox.x2=40;
  fp.pads[0].at=[-10,0];
  fp.pads[0].boardAt=[390,100];
  const {board,rules}=recipePcbInput(design,geometry,{lockedRefs:[]});
  assert.deepEqual(rules.locks.map(p=>p.ref),["J1"]);
  const next=structuredClone(board);
  const moved=transformPart(board,"R1",5.08,2.54,90);
  next.parts[1]=moved.part;
  next.pads[1]=moved.pads[0];
  const result=selectedGeometry(design,geometry,board,next,rules);
  assert.deepEqual(result.design.pcb.place.R1,[200,90,90]);
  assert.deepEqual(result.geometry.footprints[1].pads[0].boardAt,[200,80]);
  assert.deepEqual(design.pcb.place.R1,[400,100,0]);
  next.parts[0].x++;
  assert.throws(()=>selectedGeometry(design,geometry,board,next,rules),/锁定器件/);
});

function grounded(t){
  const input=sample(t);
  input.design.powers={GND:"down"};
  for(const fp of input.geometry.footprints){
    const pad=fp.pads[0];
    fp.bbox.y2=80;
    fp.pads.push({...pad,num:"2",net:"GND",at:[0,60],boardAt:[pad.boardAt[0],pad.boardAt[1]+60]});
  }
  return input;
}

test("ground plane requires native handoff and never becomes point wiring",async t=>{
  const input=grounded(t);
  const result=await runRecipePcb(input);
  assert.equal(result.info.status,"native-rebuild",JSON.stringify(result.info));
  const candidate=JSON.parse(readFileSync(result.info.evidence));
  assert.equal(candidate.rules.planes.GND.anchor,"J1.2");
  assert.deepEqual(new Set(candidate.board.pours.map(p=>p.layer)),new Set([1,2]));
  assert.ok(candidate.board.tracks.every(t=>t.net!=="GND"));
  assert.equal(JSON.parse(readFileSync(result.info.handoff)).productionEligible,false);
  assert.throws(()=>requireExplicitRoute(result),{code:"MM_PCB_NATIVE_REBUILD"});
});

test("ambiguous power inlet is not inferred from a single isolated ground pad",async t=>{
  const input=grounded(t);
  input.design.parts[0].value="AUX";
  input.geometry.footprints[1].pads.pop();
  const r=await runRecipePcb(input);
  assert.equal(r.info.status,"diagnostic");
  assert.throws(()=>requireExplicitRoute(r),{code:"MM_PCB_DIAGNOSTIC"});
  assert.ok(r.info.pending.includes("GND 入口未验证"));
});

test("wish generates H7 diagnostic before model routing or draft publication",async t=>{
  const {design,geometry,checkpointDir}=grounded(t);
  const service=new WishService({root:checkpointDir,createId:()=>"job",
    complete:()=>assert.fail("no model fallback")});
  service.draftForCurrentProject=()=>({path:join(checkpointDir,"draft"),marker:{name:"offline"}});
  service.planRecipe=async()=>({plan:{recipe:"test"},prepared:{skeleton:design,geometry},planAttempts:1});
  service.runOfficialScript=()=>assert.fail("no native writer");
  await assert.rejects(service.generate({},"synthetic"),{code:"MM_PCB_NATIVE_REBUILD"});
  assert.equal(service.pending.size,0);
  const saved=JSON.parse(readFileSync(join(checkpointDir,".pcb-loop","job","recipe-pcb.json")));
  assert.equal(saved.nativeVerified,false);
});

test("carrier uses its actual host and does not invoke a direct GND fallback",async t=>{
  const {geometry,checkpointDir:root}=grounded(t);
  mkdirSync(join(root,"recipe"));
  writeFileSync(join(root,"recipe","i2c-sensor.json"),JSON.stringify({
    parts:[{id:"J1",value:"HEADER",footprint:"HDR"}],powers:{GND:"down"}}));
  const spec={ports:[{id:"J1",role:"host",module:"ESP",sda:5,scl:6},
    {id:"J2",module:"SENSOR",address:0x42}],voltage:3.3};
  const service={root,createId:()=>"job",skillRoot:()=>root,
    async buildSchematic(design,name,work,candidateRoot,signal,prepare){
      for(const fp of geometry.footprints)for(const p of fp.pads)
        p.boardAt=p.at.map((v,k)=>v+design.pcb.place[fp.ref][k]);
      await prepare(design,geometry);
      assert.fail("no legacy writer");
    }};
  await assert.rejects(buildCarrier(service,spec),{code:"MM_PCB_NATIVE_REBUILD"});
  const info=JSON.parse(readFileSync(join(root,"job","pcb-loop","recipe-pcb.json")));
  assert.equal(JSON.parse(readFileSync(info.handoff)).planesMm.GND.anchor,"J1.2");
});


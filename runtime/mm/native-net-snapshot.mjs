export function snapshot(bin,project,cli,includePlacement=false){
const session=cli.openProject(bin,project);
try{
 const data=cli.invoke(bin,session,`
 await eda.dmt_Project.waitForReady();
 let pages,boards;
 for(let i=0;i<40;i++){
   pages=await eda.dmt_Schematic.getAllSchematicPagesInfo();
   boards=await eda.dmt_Pcb.getAllPcbsInfo();
   if(pages?.length&&boards?.length)break;
   await new Promise(r=>setTimeout(r,500));
 }
 if(pages?.length!==1||boards?.length!==1)throw Error("Expected one sheet and PCB");
 async function open(id){
   const tab=await eda.dmt_EditorControl.openDocument(id);
   await eda.dmt_EditorControl.activateDocument(tab);
   if(!await eda.dmt_EditorControl.waitForDocumentReady(tab,20000))throw Error("Not ready");
 }
 await open(pages[0].uuid);
 const sch=await eda.sch_Netlist.getNetlist();
 await open(boards[0].uuid);
 const pcb=await eda.pcb_Net.getNetlist();
 const check=await eda.pcb_Drc.checkDetailed({includeGroups:false});
 const placement=[];
 if(${includePlacement===true}){
   for(const c of await eda.pcb_PrimitiveComponent.getAll()){
     const ref=c.getState_Designator();
     if(!ref)continue;
     const pins=await c.getAllPins();
     placement.push({ref,at:[c.getState_X(),c.getState_Y(),c.getState_Rotation()],layer:c.getState_Layer(),
       pads:pins.map(p=>({num:String(p.getState_PadNumber()),net:p.getState_Net(),at:[p.getState_X(),p.getState_Y()]}))});
   }
 }
 return {sch,pcb,check,placement};
 `,{timeout:90000});

 for(const key of ["sch","pcb"])if(typeof data[key]==="string")data[key]=JSON.parse(data[key]);
 return data;
}finally{cli.closeSession(bin,session)}
}

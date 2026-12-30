import cli from "../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/cli.js";
export function snapshot(bin,project){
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
 return {sch,pcb,check};
 `,{timeout:90000});

 for(const key of ["sch","pcb"])if(typeof data[key]==="string")data[key]=JSON.parse(data[key]);
 return data;
}finally{cli.closeSession(bin,session)}
}

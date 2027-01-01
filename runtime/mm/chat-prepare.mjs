import {handlePlanMessage} from "./plan-chat.mjs";
import {requirementOperations} from "./requirement-workflow.mjs";

export function prepareChat(args,{conversations,metadataKey,requirements,requirementFlow,plans}){
  const id=conversations.prepare(args.scope,args.text,true,args.intensity,args.route);
  const turn=conversations.requests.get(id);
  if (turn.productContext || turn.kind !== "existing") return id;
  const s=conversations.state(args.scope);
  const projectId=metadataKey(s);
  const before=requirements.get(projectId);
  turn.requirementsVersion=before.version;
  const reply=handlePlanMessage({text:args.text,mode:turn.mode,plans,record:before,version:requirementFlow.context().projectVersion});
  if(reply){
    turn.type="control";
    turn.planReply=reply;
    return id;
  }
  const operations=requirementOperations(args.text,before);
  if (operations.length || /查看需求|产品需求|需求历史|需求清单|哪些需求/.test(args.text)) {
    turn.type="requirements";
    if (operations.length && turn.mode==="auto") {
      const draft=requirementFlow.propose({scope:s.scope,projectId,baseVersion:before.version,operations});
      if (s.requirementDraft) requirementFlow.pending.delete(s.requirementDraft.id);
      s.requirementDraft=draft;
      conversations.save(s);
      turn.hasProposal=true;
    }
    turn.requirementContext=JSON.stringify(before.items.map(({text,confirmed,source})=>({text,confirmed,source})));
  }
  return id;
}

'use strict';
const {buildCommanderContext}=require('../commander/context-builder.js');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.keys(v).sort().map(k=>[k,canonical(v[k])]):v;
function validateDecisionRequest(input){
 try{
  if(!exact(input,['requestId','context'])||typeof input.requestId!=='string'||!input.requestId.trim()||input.requestId.length>512)return {ok:false};
  const c=input.context;
  if(!c||Buffer.byteLength(JSON.stringify(c),'utf8')>65536||
     !Array.isArray(c.map?.rooms)||c.map.rooms.length>25||!Array.isArray(c.enemies)||c.enemies.length>128||
     !exact(c.omitted,['recentEvents','clues','searchRecords'])||!Object.values(c.omitted).every(n=>Number.isSafeInteger(n)&&n>=0))return {ok:false};
  // Reuse the actual browser whitelist/semantic validator; reject every field it
  // would remove, normalize or truncate rather than forwarding engine/debug data.
  const built=buildCommanderContext({snapshot:()=>({sessionId:c.sessionId,floorEpoch:c.floorEpoch,
   snapshotAt:c.snapshotAt,revision:c.snapshotVersion,floorMap:c.map,enemies:c.enemies,observers:c.observers}),
   selectRelevant:()=>({recentEvents:c.recentEvents,clues:c.clues,searchRecords:c.searchRecords})},
   {previousTacticalIntent:c.previousTacticalIntent,validationFeedback:c.validationFeedback,triggerReasons:c.triggerReasons});
  if(!built.ok)return {ok:false};
  const clean=structuredClone({...built.context,omitted:c.omitted});
  if(JSON.stringify(canonical(clean))!==JSON.stringify(canonical(c)))return {ok:false};
  const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
  return {ok:true,requestId:input.requestId,context:freeze(clean)};
 }catch{return {ok:false};}
}
module.exports={validateDecisionRequest};

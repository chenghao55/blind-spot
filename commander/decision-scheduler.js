'use strict';
// Poll-driven timing only; never reads engine/player state or creates timers.
(function(root) {
 const DEFAULTS=Object.freeze({minRequestIntervalMs:2000,mediumPriorityBatchWindowMs:2000,periodicDecisionIntervalMs:15000,apiTimeoutMs:10000});
 function createDecisionScheduler({wallNow,isActive,canStart,getPending,start,cancel,config={}}) {
  if(![wallNow,isActive,canStart,getPending,start,cancel].every(f=>typeof f==='function') ||
     Object.keys(config).some(k=>!Object.hasOwn(DEFAULTS,k))) throw TypeError('scheduler adapters/config');
  const timing={...DEFAULTS,...config};
  if(!Object.values(timing).every(n=>Number.isFinite(n)&&n>0&&n<=3600000)) throw RangeError('scheduler timing');
  let lastWall=-Infinity,lastStart=-Infinity,lastPeriodic=null,mediumSince=null,active=null,disposed=false,failed=false,starts=0,checks=0;
  function now(){const t=wallNow();if(!Number.isFinite(t)||t<0||t<lastWall)throw TypeError('monotonic clock');lastWall=t;return t;}
  function request(force=false) {
   const t=now();
   if(disposed||!isActive())return {ok:false,code:'INACTIVE'};
   if(active||!canStart())return {ok:false,code:'IN_FLIGHT'};
   if(failed)return {ok:false,code:'SUSPENDED'};
   if(t-lastStart<timing.minRequestIntervalMs)return {ok:false,code:'COOLDOWN'};
   const pending=getPending();
   if(!force&&!pending.meaningful&&!pending.entries.some(e=>['TASK_COMPLETED','TASK_FAILED'].includes(e.reason)))return {ok:false,code:'NO_WORK'};
   const ticket={startedAt:t};active=ticket;lastStart=t;starts++;
   // Reserve admission synchronously; tick cannot launch a second logical request.
   ticket.promise=Promise.resolve().then(()=>active===ticket&&!disposed ? start() : {ok:false,code:'CANCELLED'}).then(
    result=>{if(active===ticket){active=null;mediumSince=null;if(!result?.ok)failed=true;}return result;},
    ()=>{if(active===ticket){active=null;failed=true;}return {ok:false,code:'SERVER_ERROR'};});
   return {ok:true,promise:ticket.promise};
  }
  return Object.freeze({
   request:()=>request(true),
   tick(){
    const t=now();if(disposed)return;
    if(active&&t-active.startedAt>=timing.apiTimeoutMs){active=null;failed=true;cancel('TIMEOUT');}
    if(!isActive())return;
    const p=getPending();
    if(p.entries.some(e=>e.priority==='MEDIUM'))mediumSince??=t;else mediumSince=null;
    if(lastPeriodic===null)lastPeriodic=t;
    const periodic=t-lastPeriodic>=timing.periodicDecisionIntervalMs;
    if(periodic){lastPeriodic=t;checks++;}
    if(p.priority==='HIGH'||(mediumSince!==null&&t-mediumSince>=timing.mediumPriorityBatchWindowMs)||periodic)request();
   },
   resume(){failed=false;},
   reset(){active=null;mediumSince=null;failed=false;},
   snapshot:()=>({inFlight:!!active,lastStart:Number.isFinite(lastStart)?lastStart:null,starts,periodicChecks:checks,suspended:failed,config:{...timing}}),
   dispose(){disposed=true;active=null;}
  });
 }
 const api=Object.freeze({createDecisionScheduler,DEFAULTS});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.BlindSpotDecisionScheduler=api;
})(globalThis);

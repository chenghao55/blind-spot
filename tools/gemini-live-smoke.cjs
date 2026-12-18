'use strict';
// Manual, one-case invocation only. Requiring this module never sends requests.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {boot}=require('../tests/helpers/game-harness.cjs');
const {createConfiguredServer}=require('../server/commander-server.cjs');
const {MODEL,ENDPOINT,usageFrom}=require('../server/gemini-provider.cjs');
const CASES=Object.freeze(['fresh-floor','visual-acquisition','global-loss','estimated-sound','task-result','new-floor']);
const blocked=()=>Object.assign(new Error('PREFLIGHT_BLOCKED'),{kind:'PREFLIGHT_BLOCKED'});
function fixture(caseIndex,origin,fetchImpl){
 if(!Number.isInteger(caseIndex)||caseIndex<0||caseIndex>=CASES.length)throw blocked();
 const run=boot(20261219,{origin,fetchImpl});
 run("startGame();window.BlindSpotCommander.configure({mode:'mock',transport:'http',automatic:false});");
 if(caseIndex===5)run("const down=floorNow().stairs.find(s=>s.toFloor<game.currentFloor);if(!down)throw Error('fixture');Object.assign(game.player,down);interact();");
 run("const smokeFloor=floorNow(),smokeScope=commanderFloor.scope;const smokeAgent=commanderFloor.memory.snapshot().enemies.find(e=>e.alive);if(!smokeAgent)throw Error('fixture');");
 if(caseIndex>=1&&caseIndex<=4){
  run("game.runTime=1;const report=(eventId,payload,timestamp=1000)=>({eventId,...smokeScope,enemyId:smokeAgent.enemyId,timestamp,payload});");
  if(caseIndex===1||caseIndex===2){
   run("commanderFloor.memory.applyReport(report('fixture-spot',{type:'PLAYER_SPOTTED',observation:{position:smokeAgent.position,observedAt:900}}),1000);");
   if(caseIndex===2)run("commanderFloor.memory.applyReport(report('fixture-loss',{type:'PLAYER_LOST',lastKnown:{position:smokeAgent.position,observedAt:900}}),1000);");
  }
  if(caseIndex===3)run("commanderFloor.memory.applyReport(report('fixture-sound',{type:'SOUND_DETECTED',clue:{clueId:'fixture-estimate',soundType:'DASH',detectedAt:900,estimatedPosition:smokeAgent.position}}),1000);");
  if(caseIndex===4)run("commanderFloor.memory.applyReport(report('fixture-result',{type:'TASK_COMPLETED',taskId:'fixture-search',orderType:'SEARCH',searchRecord:{roomId:smokeAgent.position.roomId,enemyId:smokeAgent.enemyId,searchedAt:900,result:'NOT_DETECTED'}}),1000);");
 }
 return run;
}
async function runCase({caseIndex,apiKey,freeTierVerified=false,ledgerPath,reviewedFix=false,fetchImpl=fetch,now=()=>Date.now()}={}){
 if(!freeTierVerified||typeof apiKey!=='string'||!apiKey||typeof ledgerPath!=='string'||!Number.isInteger(caseIndex)||!CASES[caseIndex])throw blocked();
 fs.mkdirSync(path.dirname(ledgerPath),{recursive:true});
 const lock=ledgerPath+'.lock';let lockFd;
 try{lockFd=fs.openSync(lock,'wx');}catch{throw blocked();}
 let ledger,attempt,server;
 const save=()=>{fs.writeFileSync(ledgerPath+'.tmp',JSON.stringify(ledger,null,2)+'\n');fs.renameSync(ledgerPath+'.tmp',ledgerPath);};
 try{
  ledger=fs.existsSync(ledgerPath)?JSON.parse(fs.readFileSync(ledgerPath,'utf8')):{schemaVersion:1,model:MODEL,maxAttempts:6,attempts:[]};
  if(ledger.schemaVersion!==1||ledger.model!==MODEL||ledger.maxAttempts!==6||!Array.isArray(ledger.attempts)||ledger.attempts.length>=6||
   ledger.attempts.some(a=>a.status==='RESERVED'||!['SUCCESS','FAILED'].includes(a.status)||a.status==='FAILED'&&!reviewedFix||a.caseId===CASES[caseIndex]&&!(reviewedFix&&a.status==='FAILED')))throw blocked();
  const previous=ledger.attempts.at(-1);
  if(previous&&(!Number.isFinite(Date.parse(previous.startedAt))||now()-Date.parse(previous.startedAt)<60000))throw blocked();
  const upstream=async(url,init)=>{
   if(attempt||url!==ENDPOINT||init.method!=='POST')throw blocked();
   attempt={ordinal:ledger.attempts.length+1,caseId:CASES[caseIndex],startedAt:new Date(now()).toISOString(),status:'RESERVED',freeTierVerified:true,reviewedFix,schemaSha256:crypto.createHash('sha256').update(JSON.stringify(JSON.parse(init.body).generationConfig.responseJsonSchema)).digest('hex')};
   ledger.attempts.push(attempt);save(); // Reserve durably BEFORE sending. Crash/timeout consumes allowance.
   const response=await fetchImpl(url,init);attempt.httpStatus=response.status;
   {
    // Bound response inspection and retain only fixed categories, never raw messages.
    const reader=response.clone().body?.getReader();let size=0;const chunks=[];
    if(reader){try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>(response.ok?262144:8192)){reader.cancel().catch(()=>{});break;}chunks.push(value);}
     if(size<=(response.ok?262144:8192)){const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),message=data?.error?.message;
      if(response.ok){
       const c=data?.candidates?.[0],parts=Array.isArray(c?.content?.parts)?c.content.parts:[];
       attempt.responseShape={candidateCount:Array.isArray(data?.candidates)?data.candidates.length:0,
        finishReason:['STOP','MAX_TOKENS','SAFETY','RECITATION','OTHER'].includes(c?.finishReason)?c.finishReason:'UNKNOWN',
        partCount:parts.length,hasThought:parts.some(p=>p?.thought===true),hasSignature:parts.some(p=>p?.thoughtSignature!==undefined)};
       try{attempt.upstreamUsage=usageFrom(data?.usageMetadata)??null;}catch{attempt.upstreamUsage=null;}
       try{const d=JSON.parse(parts.filter(p=>p?.thought!==true&&typeof p?.text==='string').map(p=>p.text).join(''));
        attempt.responseShape.intentLength=typeof d?.tacticalIntent==='string'?d.tacticalIntent.length:null;
        attempt.responseShape.orderCount=Array.isArray(d?.orders)?d.orders.length:null;
       }catch{attempt.responseShape.invalidDecisionJson=true;}
      }else{
      const status=data?.error?.status;attempt.upstreamStatus=['INVALID_ARGUMENT','NOT_FOUND','PERMISSION_DENIED','UNAUTHENTICATED','RESOURCE_EXHAUSTED','UNAVAILABLE','INTERNAL'].includes(status)?status:'UNKNOWN';
      attempt.upstreamCategory=typeof message==='string'&&/schema|constraint|grammar/i.test(message)?'SCHEMA_REJECTED':typeof message==='string'&&/API.key|credential|token/i.test(message)?'CREDENTIAL_REJECTED':typeof message==='string'&&/model/i.test(message)?'MODEL_REJECTED':'OTHER';
      }
     }}catch{}finally{reader.releaseLock();}}
   }
   save();return response;
  };
  const app=createConfiguredServer({COMMANDER_PROVIDER:'gemini',COMMANDER_LIVE_ENABLED:'true',COMMANDER_GEMINI_FREE_TIER_CONFIRMED:'true',COMMANDER_GEMINI_MAX_REQUESTS:'1'},
   {credentialEnv:{GEMINI_API_KEY:apiKey},fetchImpl:upstream,now});
  server=app.server;await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  let usage=null;
  const localFetch=async(...args)=>{const response=await fetch(...args);if(response.ok){const data=await response.clone().json();usage=data.usage??null;}return response;};
  const run=fixture(caseIndex,'http://127.0.0.1:'+server.address().port,localFetch);
  const before=run('game.runTime'),start=performance.now(),pending=run('window.BlindSpotCommander.decide()');
  // Exercise real simulation/input-side progress while inference is pending.
  run('for(let n=0;n<2;n++)update(.04)');
  const result=await pending;
  if(!attempt)throw blocked();
  const context=JSON.parse(run("JSON.stringify(window.BlindSpotCommander.inspect().traces.find(t=>t.kind==='REQUEST').context)"));
  const outcomes=result.outcomes??[];
  Object.assign(attempt,{status:result.ok?'SUCCESS':'FAILED',code:result.ok?'ACCEPTED':result.code,
   durationMs:Math.round((performance.now()-start)*1000)/1000,contextSha256:crypto.createHash('sha256').update(JSON.stringify(context)).digest('hex'),
   contextBytes:Buffer.byteLength(JSON.stringify(context)),context,usage:usage??attempt.upstreamUsage??null,usageSource:usage?'validated HTTP response':attempt.upstreamUsage?'upstream metadata on rejected decision':'unavailable',
   applied:outcomes.filter(o=>o.status==='APPLIED'||o.status==='UNCHANGED').length,rejected:outcomes.filter(o=>o.status==='REJECTED').length,
   outcomes,tacticalIntent:result.ok?result.tacticalIntent:null,simulationAdvanced:run('game.runTime')>before,
   appliedOrders:JSON.parse(run('JSON.stringify(smokeFloor.enemies.map(e=>e.taskExecution?.getTask()?.order).filter(Boolean))')),
   costUsd:null,costNote:'No paid activation; account billing not queried. Free tier verified in AI Studio before test.'});
  save();run('menu()');
  return {caseId:attempt.caseId,status:attempt.status,code:attempt.code,requestsUsed:ledger.attempts.length,durationMs:attempt.durationMs,usage:attempt.usage,applied:attempt.applied,rejected:attempt.rejected,simulationAdvanced:attempt.simulationAdvanced};
 }catch(error){
  if(attempt){attempt.status='FAILED';attempt.code=['AUTH','CONFIG','NETWORK','RATE_LIMIT','TIMEOUT','MALFORMED_RESPONSE','SERVER_ERROR'].includes(error?.kind)?error.kind:'TEST_ABORTED';save();}
  throw blocked();
 }finally{
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  fs.closeSync(lockFd);fs.unlinkSync(lock);
 }
}
if(require.main===module){
 const args=process.argv.slice(2),index=args.find(a=>/^--case=[0-5]$/.test(a));
 if(!index||![2,3].includes(args.length)||!args.includes('--free-tier-verified')||args.length===3&&!args.includes('--reviewed-fix')){console.error('Explicit --case=0..5 and --free-tier-verified required; no request sent.');process.exitCode=1;}
 else runCase({caseIndex:Number(index.slice(7)),apiKey:process.env.GEMINI_API_KEY,freeTierVerified:true,reviewedFix:args.includes('--reviewed-fix'),
  ledgerPath:path.resolve(__dirname,'../docs/ai-commander/measurements/m10-3.json')})
  .then(result=>{console.log(JSON.stringify(result));if(result.status!=='SUCCESS')process.exitCode=1;})
  .catch(()=>{console.error('PREFLIGHT_BLOCKED: inspect sanitized ledger and local configuration; no automatic retry.');process.exitCode=1;});
}
module.exports={runCase,fixture,CASES};

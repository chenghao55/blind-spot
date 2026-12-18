'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runCase,fixture,CASES}=require('../tools/gemini-live-smoke.cjs');
const {validateDecisionRequest}=require('../server/request-schema.cjs');
function scratch(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gemini-smoke-'));t.after(()=>{for(const name of ['ledger.json','ledger.json.tmp','ledger.json.lock']){const file=path.join(dir,name);if(fs.existsSync(file))fs.unlinkSync(file);}fs.rmdirSync(dir);});return path.join(dir,'ledger.json');}
const ok=async(_url,init)=>{
 const context=JSON.parse(JSON.parse(init.body).contents[0].parts[0].text);
 return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tacticalIntent:'fixture only',orders:[{enemyId:context.enemies[0].enemyId,type:'IDLE',target:null}]})}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:10,thoughtsTokenCount:0,totalTokenCount:110}}),{headers:{'content-type':'application/json'}});
};
test('smoke requires explicit verification and key before any transport or ledger',async t=>{
 const ledgerPath=scratch(t);let calls=0;
 for(const options of [{apiKey:'fake'},{freeTierVerified:true},{apiKey:'fake',freeTierVerified:true,caseIndex:6}])
  await assert.rejects(runCase({caseIndex:0,ledgerPath,fetchImpl:()=>{calls++;},...options}),e=>e.kind==='PREFLIGHT_BLOCKED');
 assert.equal(calls,0);assert.equal(fs.existsSync(ledgerPath),false);
});
test('all six controlled game contexts are canonical and only permitted fixture observations appear',()=>{
 const states=[];
 for(let i=0;i<CASES.length;i++){
  const run=fixture(i,'http://127.0.0.1:9999',()=>{throw Error('offline');});
  const c=JSON.parse(run('JSON.stringify(BlindSpotContextBuilder.buildCommanderContext(commanderFloor.memory).context)'));
  assert.equal(validateDecisionRequest({requestId:'fixture',context:c}).ok,true);states.push(c.player.status);
  if(i===3){assert.equal(c.clues[0].clueId,'fixture-estimate');assert.equal(c.clues[0].trueSource,undefined);}
  if(i===4)assert.equal(c.searchRecords[0].result,'NOT_DETECTED');
  if(i===5)assert.equal(c.recentEvents.length,0);
  run('menu()');
 }
 assert.deepEqual(states,['UNKNOWN','VISIBLE','LOST','UNKNOWN','UNKNOWN','UNKNOWN']);
});
test('manual smoke reserves before outbound, validates/applies through game HTTP and reports safe usage',async t=>{
 const ledgerPath=scratch(t);let reserved=false;
 const result=await runCase({caseIndex:0,apiKey:'fixture-secret-not-real',freeTierVerified:true,ledgerPath,fetchImpl:async(...args)=>{reserved=JSON.parse(fs.readFileSync(ledgerPath)).attempts[0].status==='RESERVED';return ok(...args);}});
 assert.equal(reserved,true);assert.equal(result.status,'SUCCESS');assert.equal(result.applied,1);assert.equal(result.rejected,0);assert.equal(result.simulationAdvanced,true);
 assert.deepEqual(result.usage,{inputTokens:100,outputTokens:10,totalTokens:110});
 const archived=JSON.parse(fs.readFileSync(ledgerPath));assert.equal(archived.attempts[0].appliedOrders[0].type,'IDLE');
 assert.equal(fs.readFileSync(ledgerPath,'utf8').includes('fixture-secret-not-real'),false);
 assert.equal(fs.existsSync(ledgerPath+'.lock'),false);
 let calls=0;await assert.rejects(runCase({caseIndex:1,apiKey:'fake',freeTierVerified:true,ledgerPath,fetchImpl:()=>calls++}),e=>e.kind==='PREFLIGHT_BLOCKED');assert.equal(calls,0);
});
test('smoke fails closed on previous failure, lock, six attempts and repeated case across process-like calls',async t=>{
 const ledgerPath=scratch(t);let calls=0;
 const attempt={ordinal:1,caseId:'fresh-floor',status:'SUCCESS',startedAt:'2026-01-01T00:00:00.000Z'};
 for(const attempts of [[{...attempt,status:'RESERVED'}],[{...attempt,status:'FAILED'}],Array(6).fill(attempt),[attempt]]){
  fs.writeFileSync(ledgerPath,JSON.stringify({schemaVersion:1,model:'gemini-3.5-flash-lite',maxAttempts:6,attempts}));
  await assert.rejects(runCase({caseIndex:0,apiKey:'fake',freeTierVerified:true,ledgerPath,fetchImpl:()=>calls++}),e=>e.kind==='PREFLIGHT_BLOCKED');
 }
 fs.writeFileSync(ledgerPath+'.lock','');await assert.rejects(runCase({caseIndex:1,apiKey:'fake',freeTierVerified:true,ledgerPath,fetchImpl:()=>calls++}),e=>e.kind==='PREFLIGHT_BLOCKED');assert.equal(calls,0);
});
test('upstream failure counts once durably, redacts body and blocks further calls',async t=>{
 const ledgerPath=scratch(t);let calls=0;
 const result=await runCase({caseIndex:0,apiKey:'fake',freeTierVerified:true,ledgerPath,fetchImpl:async()=>{calls++;return new Response(JSON.stringify({error:{status:'RESOURCE_EXHAUSTED',message:'private-marker'}}),{status:429});}});
 assert.equal(result.status,'FAILED');assert.equal(result.code,'RATE_LIMIT');assert.equal(calls,1);
 assert.equal(fs.readFileSync(ledgerPath,'utf8').includes('private-marker'),false);
 await assert.rejects(runCase({caseIndex:1,apiKey:'fake',freeTierVerified:true,ledgerPath,fetchImpl:()=>calls++}),e=>e.kind==='PREFLIGHT_BLOCKED');assert.equal(calls,1);
});

test('reviewed manual fix retains failed attempt and total count, without automatically retrying',async t=>{
 const ledgerPath=scratch(t);const before={schemaVersion:1,model:'gemini-3.5-flash-lite',maxAttempts:6,attempts:[{ordinal:1,caseId:'fresh-floor',status:'FAILED',startedAt:'2026-01-01T00:00:00.000Z'}]};
 fs.writeFileSync(ledgerPath,JSON.stringify(before));let calls=0;
 const result=await runCase({caseIndex:0,apiKey:'fake',freeTierVerified:true,reviewedFix:true,ledgerPath,fetchImpl:async(...args)=>{calls++;return ok(...args);}});
 assert.equal(calls,1);assert.equal(result.status,'SUCCESS');assert.equal(result.requestsUsed,2);
 const ledger=JSON.parse(fs.readFileSync(ledgerPath));assert.equal(ledger.attempts[0].status,'FAILED');assert.equal(ledger.attempts[1].reviewedFix,true);
});

test('review acknowledgement cannot bypass six attempts or an unresolved reservation',async t=>{
 const ledgerPath=scratch(t);let calls=0;
 for(const attempts of [Array.from({length:6},(_,i)=>({ordinal:i+1,caseId:'fresh-floor',status:'FAILED',startedAt:'2026-01-01T00:00:00.000Z'})),[{ordinal:1,caseId:'fresh-floor',status:'RESERVED',startedAt:'2026-01-01T00:00:00.000Z'}]]){
  fs.writeFileSync(ledgerPath,JSON.stringify({schemaVersion:1,model:'gemini-3.5-flash-lite',maxAttempts:6,attempts}));
  await assert.rejects(runCase({caseIndex:1,apiKey:'fake',freeTierVerified:true,reviewedFix:true,ledgerPath,fetchImpl:()=>calls++}),e=>e.kind==='PREFLIGHT_BLOCKED');
 }
 assert.equal(calls,0);
});

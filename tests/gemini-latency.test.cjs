'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {diagnose,prepareRequest,BATCH,MAX_REQUESTS,DEADLINE_MS}=require('../tools/gemini-latency-diagnostic.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
const {createGeminiProvider}=require('../server/gemini-provider.cjs');
const context=()=>buildCommanderContext(createCurrentState({sessionId:'s',floorEpoch:'f',floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[]})).context;
const payload=()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"tacticalIntent":"diagnostic only","orders":[]}',thoughtSignature:'private-signature'}]}}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:3,thoughtsTokenCount:0,totalTokenCount:13}});
const response=()=>new Response(JSON.stringify(payload()),{headers:{'content-type':'application/json'}});
function file(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gemini-latency-'));t.after(()=>{for(const name of ['ledger.json','ledger.json.tmp','ledger.json.lock']){const f=path.join(dir,name);if(fs.existsSync(f))fs.unlinkSync(f);}fs.rmdirSync(dir);});return path.join(dir,'ledger.json');}
const blocked=e=>e.kind==='PREFLIGHT_BLOCKED';
test('diagnostic requires explicit free-tier/key/deadline gates before transport',async t=>{
 const ledgerPath=file(t);let calls=0;
 for(const extra of [{freeTierVerified:false},{apiKey:''},{timeoutMs:30001}])await assert.rejects(diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:()=>calls++,...extra}),blocked);
 assert.equal(calls,0);assert.equal(DEADLINE_MS,30000);assert.equal(MAX_REQUESTS,3);
 assert.throws(()=>createGeminiProvider({timeoutMs:30001}),e=>e.kind==='CONFIG');
});
test('captured diagnostic payload equals production payload and parser ignores signatures',async t=>{
 const c=context(),body=await prepareRequest(c);let productionBody;
 await createGeminiProvider({enabled:true,freeTierConfirmed:true,apiKey:'fake',fetchImpl:async(_url,init)=>{productionBody=init.body;return response();}}).decide(c);
 assert.equal(body,productionBody);
 const ledgerPath=file(t),result=await diagnose({apiKey:'fixture-secret',freeTierVerified:true,ledgerPath,context:c,fetchImpl:async()=>response()});
 assert.equal(result.status,'SUCCESS');assert.deepEqual(result.usage,{inputTokens:10,outputTokens:3,totalTokens:13});
 const text=fs.readFileSync(ledgerPath,'utf8');assert.equal(text.includes('fixture-secret'),false);assert.equal(text.includes('private-signature'),false);
 assert.equal(JSON.parse(text).attempts[0].appliedToGame,false);
});
test('stages measure delayed headers/body separately and allow results beyond the historical game 8s budget',async t=>{
 let wall=0,reads=0;const data=Buffer.from(JSON.stringify(payload()));const ledgerPath=file(t);
 const result=await diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),clock:()=>wall,fetchImpl:async()=>{
  wall=9000;assert.equal(JSON.parse(fs.readFileSync(ledgerPath)).attempts[0].status,'RESERVED');
  return {status:200,headers:new Headers({'content-type':'application/json'}),body:{getReader(){return {async read(){wall+=1000;return reads++?{done:true}:{done:false,value:data};},releaseLock(){},async cancel(){}};}}};
 }});
 assert.equal(result.status,'SUCCESS');assert.equal(result.timing.headersMs,9000);assert.equal(result.timing.firstBodyByteMs,10000);
 assert.equal(result.timing.bodyCompleteMs,11000);assert.equal(result.timing.parseCompleteMs,11000);assert.equal(result.timing.totalMs,11000);
});
test('deadline settles ignored abort, counts once and prevents late timing/ledger changes',async t=>{
 const ledgerPath=file(t);let resolveLate,signal;
 const result=await diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),timeoutMs:20,fetchImpl:(_u,init)=>{signal=init.signal;return new Promise(r=>resolveLate=r);}});
 assert.equal(result.code,'TIMEOUT');assert.equal(signal.aborted,true);const before=fs.readFileSync(ledgerPath,'utf8');
 resolveLate(response());await new Promise(r=>setImmediate(r));assert.equal(fs.readFileSync(ledgerPath,'utf8'),before);
 assert.equal(result.timing.headersMs,null);assert.equal(result.remainingAuthorizedRequests,2);
});
test('deadline includes stalled body reads and cancels the reader',async t=>{
 const ledgerPath=file(t);let cancelled=0;
 const result=await diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),timeoutMs:20,fetchImpl:async()=>({status:200,headers:new Headers(),body:{getReader(){return {read:()=>new Promise(()=>{}),cancel:async()=>{cancelled++;},releaseLock(){}};}}})});
 assert.equal(result.code,'TIMEOUT');assert.notEqual(result.timing.headersMs,null);assert.equal(result.timing.bodyCompleteMs,null);assert.ok(cancelled>=1);
});
test('three-call cap/reservation/auth stop and locks survive independent invocations; old ledger untouched',async t=>{
 const ledgerPath=file(t);let calls=0;
 const base={schemaVersion:1,batchId:BATCH,model:'gemini-3.5-flash-lite',maxRequests:3,deadlineMs:30000};
 for(const attempts of [Array(3).fill({status:'SUCCESS',startedAt:'2026-01-01T00:00:00Z'}),[{status:'RESERVED'}],[{status:'FAILED',code:'AUTH',startedAt:'2026-01-01T00:00:00Z'}]]){
  fs.writeFileSync(ledgerPath,JSON.stringify({...base,attempts}));await assert.rejects(diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:()=>calls++}),blocked);
 }
 fs.writeFileSync(ledgerPath,JSON.stringify({schemaVersion:1,model:'gemini-3.5-flash-lite',maxAttempts:6,attempts:[]}));const old=fs.readFileSync(ledgerPath,'utf8');
 await assert.rejects(diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:()=>calls++}),blocked);assert.equal(fs.readFileSync(ledgerPath,'utf8'),old);
 fs.writeFileSync(ledgerPath+'.lock','');await assert.rejects(diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:()=>calls++}),blocked);assert.equal(calls,0);
});
test('quota/body/encoding failures retain only fixed errors and count the attempted request',async t=>{
 const ledgerPath=file(t);let calls=0;
 const result=await diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:async()=>{calls++;return new Response('secret-marker',{status:429});}});
 assert.equal(result.code,'RATE_LIMIT');assert.equal(result.httpStatus,429);assert.equal(calls,1);assert.equal(fs.readFileSync(ledgerPath,'utf8').includes('secret-marker'),false);
 await assert.rejects(diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:()=>calls++}),blocked);assert.equal(calls,1);
});

test('cooldown and identical-payload gate block extra sends, while a manual later sample retains count',async t=>{
 const ledgerPath=file(t);let calls=0,time=Date.parse('2026-12-19T00:00:00Z');const opts={apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),now:()=>time,fetchImpl:async()=>{calls++;return response();}};
 assert.equal((await diagnose(opts)).ordinal,1);
 await assert.rejects(diagnose(opts),blocked);assert.equal(calls,1);time+=60000;
 const changed=structuredClone(context());changed.previousTacticalIntent='different fixture';
 await assert.rejects(diagnose({...opts,context:changed}),blocked);assert.equal(calls,1);
 const next=await diagnose({...opts,context:undefined});assert.equal(next.ordinal,2);assert.equal(calls,2);
 assert.equal(next.remainingAuthorizedRequests,1);assert.equal(next.timing.validationSettledMs!==null,true);
});
test('bad encoding and oversized bodies stop before accepted output, without leaking raw text',async t=>{
 for(const variant of ['utf8','size']){
  const ledgerPath=file(t);
  const result=await diagnose({apiKey:'fake',freeTierVerified:true,ledgerPath,context:context(),fetchImpl:async()=>variant==='utf8'?
   new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}}):new Response('private-marker',{headers:{'content-type':'application/json','content-length':'262145'}})});
  assert.equal(result.code,'MALFORMED_RESPONSE');assert.equal(fs.readFileSync(ledgerPath,'utf8').includes('private-marker'),false);
 }
});

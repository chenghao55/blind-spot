'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createGeminiProvider,usageFrom,DECISION_SCHEMA,ENDPOINT}=require('../server/gemini-provider.cjs');
const {createConfiguredServer}=require('../server/commander-server.cjs');
const {loadCommanderConfig}=require('../server/config.cjs');
const {createConfiguredProvider}=require('../server/providers.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
const {createHttpProvider}=require('../commander/http-provider.js');
const {validateDecision}=require('../commander/order-validator.js');
const context=()=>buildCommanderContext(createCurrentState({sessionId:'s',floorEpoch:'f',floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[]})).context;
const decision={tacticalIntent:'bounded fixture',orders:[]};
const payload=(d=decision)=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(d)}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:12,thoughtsTokenCount:3,totalTokenCount:115}});
const response=(data=payload(),status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
const configured=(fetchImpl,extra={})=>createGeminiProvider({enabled:true,freeTierConfirmed:true,apiKey:'fixture-key-not-real',fetchImpl,...extra});
const kind=k=>e=>e.kind===k&&e.message===k&&!e.message.includes('fixture-key');
test('Gemini selection remains disabled, never reads keys or calls transport until explicitly enabled',async()=>{
 let calls=0;const env=new Proxy({},{get(){throw Error('must not read credential');}});
 const cfg=loadCommanderConfig({COMMANDER_PROVIDER:'gemini'});assert.equal(cfg.liveEnabled,false);assert.equal(cfg.freeTierConfirmed,false);
 const provider=createConfiguredProvider(cfg,{credentialEnv:env,fetchImpl:()=>{calls++;throw Error('network forbidden');}});
 await assert.rejects(provider.decide(context()),kind('CONFIG'));assert.equal(calls,0);
 assert.equal(loadCommanderConfig({}).provider,'mock');
 for(const e of [{COMMANDER_PROVIDER:'gemini',COMMANDER_LIVE_ENABLED:'true'},
  {COMMANDER_PROVIDER:'gemini',COMMANDER_GEMINI_MAX_REQUESTS:'31'},
  {COMMANDER_PROVIDER:'mock',COMMANDER_LIVE_ENABLED:'true',COMMANDER_GEMINI_FREE_TIER_CONFIRMED:'true'},
  {COMMANDER_PROVIDER:'gemini',COMMANDER_MOCK_FIXTURE:'x.json'},
  {COMMANDER_LIVE_ENABLED:'yes'}])assert.throws(()=>loadCommanderConfig(e),kind('CONFIG'));
 assert.throws(()=>createConfiguredProvider(loadCommanderConfig({COMMANDER_PROVIDER:'gemini',COMMANDER_LIVE_ENABLED:'true',COMMANDER_GEMINI_FREE_TIER_CONFIRMED:'true'}),{credentialEnv:{}}),kind('CONFIG'));
});
test('Gemini sends fixed endpoint, six-part system rules, authorized context and six command/target shapes',async()=>{
 let request;const c=context(),usage=[];
 const p=configured(async(url,init)=>{request={url,init};return response();});
 assert.deepEqual(await p.decide(c,undefined,{onUsage:u=>usage.push(u)}),decision);
 assert.equal(request.url,ENDPOINT);assert.equal(request.url.includes('fixture-key'),false);
 assert.equal(request.init.headers['x-goog-api-key'],'fixture-key-not-real');assert.equal(request.init.redirect,'error');assert.equal(request.init.signal.aborted,true);
 const body=JSON.parse(request.init.body);assert.deepEqual(JSON.parse(body.contents[0].parts[0].text),c);
 assert.equal(body.systemInstruction.parts[0].text.includes('Prevent the player'),true);
 assert.deepEqual(body.generationConfig.responseJsonSchema,DECISION_SCHEMA);
 assert.equal(DECISION_SCHEMA.properties.orders.maxItems,undefined);assert.deepEqual(body.generationConfig.thinkingConfig,{thinkingLevel:'MINIMAL',includeThoughts:false});assert.equal(body.generationConfig.maxOutputTokens,4096);assert.equal(body.generationConfig.candidateCount,1);
 assert.equal(body.tools,undefined);assert.equal(body.cachedContent,undefined);
 const branches=DECISION_SCHEMA.properties.orders.items.anyOf;
 assert.deepEqual(branches.map(b=>b.properties.type.enum[0]),['MOVE','SEARCH','GUARD','INVESTIGATE','PATROL','IDLE']);
 assert.deepEqual(branches[0].properties.target.required,['roomId']);assert.equal(branches[5].properties.target.type,'null');
 assert.deepEqual(usage,[{inputTokens:100,outputTokens:15,totalTokens:115}]);
 assert.equal(Object.isFrozen(DECISION_SCHEMA.properties.orders.items),true);
});
test('Gemini enforces canonical context, full input bytes and never sends malformed input',async()=>{
 let calls=0;const p=configured(async()=>{calls++;return response();});
 await assert.rejects(p.decide({...context(),hiddenPosition:{x:1,y:1}}),kind('CONFIG'));
 const c=structuredClone(context());c.previousTacticalIntent='x'.repeat(501);
 await assert.rejects(p.decide(c),kind('CONFIG'));assert.equal(calls,0);
 const large=structuredClone(context());large.map.floorId='x'.repeat(60000);
 assert.equal(require('../server/request-schema.cjs').validateDecisionRequest({requestId:'x',context:large}).ok,true);
 await assert.rejects(p.decide(large),kind('CONFIG'));assert.equal(calls,0);
});
test('Gemini keeps per-order live validation and permits empty/independent partial updates',async()=>{
 const orders=[{enemyId:'a',type:'IDLE',target:null},{enemyId:'b',type:'BOGUS',target:null}];
 const output=await configured(async()=>response(payload({...decision,orders}))).decide(context());
 const checked=validateDecision(output,{isCurrent:()=>true,now:()=>0,getEnemy:id=>({enemyId:id,alive:true,currentFloor:true}),checkTarget:()=>null});
 assert.equal(checked.accepted.length,1);assert.equal(checked.rejected[0].code,'INVALID_TYPE');
});
test('Gemini rejects malformed/truncated/blocked/tool/thought/multiple responses without leaking upstream fields',async()=>{
 const bad=[{},payload({...decision,extra:'secret'}),payload({...decision,tacticalIntent:'x'.repeat(501)}),payload({...decision,orders:Array(129).fill(null)}),
  {...payload(),candidates:[]},{...payload(),candidates:[...payload().candidates,...payload().candidates]},
  {...payload(),promptFeedback:{blockReason:'SAFETY'}},
  {candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:JSON.stringify(decision)}]}}]},
  {candidates:[{finishReason:'STOP',content:{parts:[{functionCall:{name:'secret'}}]}}]},
  {candidates:[{finishReason:'STOP',content:{parts:[{text:'secret',thought:true},{text:JSON.stringify(decision)}]}}]}];
 for(const b of bad)await assert.rejects(configured(async()=>response(b)).decide(context()),kind('MALFORMED_RESPONSE'));
 await assert.rejects(configured(async()=>new Response('not json',{headers:{'content-type':'application/json'}})).decide(context()),kind('MALFORMED_RESPONSE'));
 await assert.rejects(configured(async()=>response(payload(),200,{'content-type':'text/html'})).decide(context()),kind('MALFORMED_RESPONSE'));
 await assert.rejects(configured(async()=>response(payload(),200,{'content-length':'262145'})).decide(context()),kind('MALFORMED_RESPONSE'));
 await assert.rejects(configured(async()=>new Response('x'.repeat(262145),{headers:{'content-type':'application/json'}})).decide(context()),kind('MALFORMED_RESPONSE'));
 await assert.rejects(configured(async()=>new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}})).decide(context()),kind('MALFORMED_RESPONSE'));
});
test('Gemini usage whitelists safe counts including thinking and preserves unknowns',()=>{
 assert.equal(usageFrom(undefined),undefined);assert.equal(usageFrom({}),undefined);
 assert.deepEqual(usageFrom({promptTokenCount:2,candidatesTokenCount:3,secret:'private'}),{inputTokens:2});
 assert.deepEqual(usageFrom({candidatesTokenCount:3,thoughtsTokenCount:0}),{outputTokens:3});
 for(const v of [null,[],{promptTokenCount:-1},{thoughtsTokenCount:1.5},{totalTokenCount:'3'},
  {candidatesTokenCount:Number.MAX_SAFE_INTEGER,thoughtsTokenCount:1}])assert.throws(()=>usageFrom(v),kind('MALFORMED_RESPONSE'));
});
test('Gemini caps attempts, shares cooldown/concurrency and performs no internal retries',async()=>{
 let time=0,calls=0,release;
 const p=configured(async()=>{calls++;if(calls===1)await new Promise(r=>release=r);return response();},{now:()=>time,maxRequests:2});
 const first=p.decide(context());await new Promise(r=>setImmediate(r));
 await assert.rejects(p.decide(context()),kind('RATE_LIMIT'));release();await first;
 await assert.rejects(p.decide(context()),kind('RATE_LIMIT'));time=60000;await p.decide(context());
 time=120000;await assert.rejects(p.decide(context()),kind('BUDGET_EXHAUSTED'));assert.equal(calls,2);
});
test('Gemini maps sanitized failures and latches quota/auth/config failures rather than retrying',async()=>{
 for(const [status,expected] of [[401,'AUTH'],[403,'AUTH'],[400,'CONFIG'],[404,'CONFIG'],[429,'RATE_LIMIT'],[500,'SERVER_ERROR']]){
  let calls=0,time=0;const p=configured(async()=>{calls++;return response({secret:'fixture-key-not-real'},status,{'retry-after':'120'});},{now:()=>time});
  await assert.rejects(p.decide(context()),e=>kind(expected)(e)&&(status!==429||e.retryAfterMs===120000));
  assert.equal(calls,1);time=60000;
  if(status!==500){await assert.rejects(p.decide(context()),kind('CONFIG'));assert.equal(calls,1);}
 }
 await assert.rejects(configured(async()=>{throw Error('fixture-key-not-real');}).decide(context()),kind('NETWORK'));
});
test('Gemini cancellation/timeout settle even when transport ignores abort; late results cannot emit usage',async()=>{
 for(const action of ['cancel','timeout']){
  let release,seenSignal,usages=0;const p=configured(async(_u,init)=>{seenSignal=init.signal;await new Promise(r=>release=r);return response();},{timeoutMs:action==='cancel'?8000:20});
  const abort=new AbortController(),pending=p.decide(context(),abort.signal,{onUsage:()=>usages++});
  const checked=assert.rejects(pending,kind(action==='cancel'?'CANCELLED':'TIMEOUT'));
  await new Promise(r=>setImmediate(r));if(action==='cancel')abort.abort();
  await checked;assert.equal(seenSignal.aborted,true);
  release();await new Promise(r=>setImmediate(r));assert.equal(usages,0);
 }
 let calls=0;const abort=new AbortController();abort.abort();
 await assert.rejects(configured(async()=>{calls++;return response();}).decide(context(),abort.signal),kind('CANCELLED'));assert.equal(calls,0);
});
test('Gemini timeout covers stalled body reads and aborts the transport',async()=>{
 let sig;const p=configured(async(_u,init)=>{sig=init.signal;return new Response(new ReadableStream({start(){}}),{headers:{'content-type':'application/json'}});},{timeoutMs:20});
 await assert.rejects(p.decide(context()),kind('TIMEOUT'));assert.equal(sig.aborted,true);
});
test('configured Gemini crosses real loopback HTTP boundary with fake upstream and browser usage callback',async t=>{
 let calls=0;const env={COMMANDER_PROVIDER:'gemini',COMMANDER_LIVE_ENABLED:'true',COMMANDER_GEMINI_FREE_TIER_CONFIRMED:'true'};
 const app=createConfiguredServer(env,{credentialEnv:{GEMINI_API_KEY:'fixture-key-not-real'},fetchImpl:async()=>{calls++;return response();}});
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));});
 const origin='http://127.0.0.1:'+app.server.address().port,usage=[];
 const browser=createHttpProvider({origin});
 assert.deepEqual(await browser.decide(context(),undefined,{requestId:'roundtrip',onUsage:u=>usage.push(u)}),decision);
 assert.deepEqual(usage,[{inputTokens:100,outputTokens:15,totalTokens:115}]);assert.equal(calls,1);
});
test('server ignores malformed provider usage instead of returning unsafe metadata',async t=>{
 const {createCommanderServer}=require('../server/commander-server.cjs');
 const server=createCommanderServer({provider:{decide(_c,_s,m){m.onUsage({inputTokens:1,secret:'fixture-key-not-real'});return decision;}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
 const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/commander/decide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:'x',context:context()})});
 assert.deepEqual(await r.json(),{requestId:'x',decision});
});

test('Gemini passes all six command shapes, optional MOVE position and ignores callback exceptions',async()=>{
 const targets=[['MOVE',{roomId:'0'}],['MOVE',{roomId:'0',position:{x:10,y:20}}],['SEARCH',{roomId:'0'}],
  ['GUARD',{roomId:'0',x:10,y:20}],['INVESTIGATE',{clueId:'known'}],['PATROL',{roomId:'0',radius:0}],['IDLE',null]];
 const orders=targets.map(([type,target],i)=>({enemyId:String(i),type,target}));
 const d={...decision,orders};
 assert.deepEqual(await configured(async()=>response(payload(d))).decide(context(),undefined,{onUsage(){throw Error('ignored');}}),d);
 for(const order of orders)assert.deepEqual(require('../commander/task-controller.js').normalizeOrder(order,order.enemyId),order);
});
test('Gemini aborts a pending body read, cancels reader and suppresses late usage',async()=>{
 let cancel=0,readStarted;const ready=new Promise(r=>readStarted=r);
 const p=configured(async()=>new Response(new ReadableStream({pull(){readStarted();},cancel(){cancel++;}}),{headers:{'content-type':'application/json'}}));
 const abort=new AbortController(),pending=p.decide(context(),abort.signal);await ready;await new Promise(r=>setImmediate(r));abort.abort();
 await assert.rejects(pending,kind('CANCELLED'));await new Promise(r=>setImmediate(r));assert.equal(cancel,1);
});

test('Gemini accepts and discards opaque text-part signatures, never accepts thought text',async()=>{
 const data=payload();data.candidates[0].content.parts[0].thoughtSignature='private-signature-marker';data.candidates[0].content.parts[0].thought=false;
 const result=await configured(async()=>response(data)).decide(context());assert.deepEqual(result,decision);assert.equal(JSON.stringify(result).includes('private-signature-marker'),false);
 data.candidates[0].content.parts[0].thoughtSignature={private:'object'};
 await assert.rejects(configured(async()=>response(data)).decide(context()),kind('MALFORMED_RESPONSE'));
});

test('30-call session budget survives floor changes; 10s cooldown is global; new sessions get fresh budgets',async()=>{
 let time=0,calls=0;const p=configured(async()=>{calls++;return response();},{now:()=>time});
 const c=structuredClone(context());
 for(let i=0;i<30;i++){time=i*10000;c.floorEpoch='floor-'+i;await p.decide(c);}
 await assert.rejects(p.decide(c),kind('BUDGET_EXHAUSTED'));assert.equal(calls,30);
 const next=structuredClone(context());next.sessionId='new-game';
 time+=9999;await assert.rejects(p.decide(next),e=>kind('RATE_LIMIT')(e)&&e.retryAfterMs===1);
 time++;await p.decide(next);assert.equal(calls,31);
});

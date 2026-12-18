'use strict';
// Separate manual diagnostic: game files/deadlines are never modified.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createGeminiProvider,MODEL,ENDPOINT}=require('../server/gemini-provider.cjs');
const {normalizeOrder}=require('../commander/task-controller.js');
const {fixture}=require('./gemini-live-smoke.cjs');
const BATCH='LATENCY-01',MAX_REQUESTS=3,DEADLINE_MS=30000,MAX_BYTES=262144;
const fail=kind=>Object.assign(new Error(kind),{kind});
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const round=n=>Math.round(n*1000)/1000;
function gameContext(){
 const run=fixture(0,'http://127.0.0.1:1',()=>{throw fail('NETWORK_FORBIDDEN');});
 try{return JSON.parse(run("JSON.stringify(BlindSpotContextBuilder.buildCommanderContext(commanderFloor.memory,{triggerReasons:['MANUAL','LATENCY_DIAGNOSTIC']}).context)"));}
 finally{run('menu()');}
}
async function prepareRequest(context){
 let body;
 // A synthetic response captures the exact production request without network/key access.
 const provider=createGeminiProvider({enabled:true,freeTierConfirmed:true,apiKey:'diagnostic-fixture-not-a-real-key',maxRequests:1,
  fetchImpl:async(url,init)=>{if(url!==ENDPOINT)throw fail('CONFIG');body=init.body;
   return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"tacticalIntent":"","orders":[]}'}]}}]}),{headers:{'content-type':'application/json'}});}});
 await provider.decide(context);return body;
}
async function diagnose({apiKey,freeTierVerified=false,ledgerPath,context,fetchImpl=globalThis.fetch,
 timeoutMs=DEADLINE_MS,clock=()=>performance.now(),now=()=>Date.now()}={}){
 if(!freeTierVerified||typeof apiKey!=='string'||!apiKey||apiKey.length>512||/[\s\x00-\x1f\x7f]/.test(apiKey)||
  typeof ledgerPath!=='string'||typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>DEADLINE_MS)throw fail('PREFLIGHT_BLOCKED');
 fs.mkdirSync(path.dirname(ledgerPath),{recursive:true});
 const lock=ledgerPath+'.lock';let fd;try{fd=fs.openSync(lock,'wx');}catch{throw fail('PREFLIGHT_BLOCKED');}
 let ledger,attempt,reader,timer,finished=false;const controller=new AbortController();
 const save=()=>{fs.writeFileSync(ledgerPath+'.tmp',JSON.stringify(ledger,null,2)+'\n');fs.renameSync(ledgerPath+'.tmp',ledgerPath);};
 try{
  ledger=fs.existsSync(ledgerPath)?JSON.parse(fs.readFileSync(ledgerPath,'utf8')):
   {schemaVersion:1,batchId:BATCH,model:MODEL,maxRequests:MAX_REQUESTS,deadlineMs:DEADLINE_MS,attempts:[]};
  if(ledger.schemaVersion!==1||ledger.batchId!==BATCH||ledger.model!==MODEL||ledger.maxRequests!==MAX_REQUESTS||ledger.deadlineMs!==DEADLINE_MS||
   !Array.isArray(ledger.attempts)||ledger.attempts.length>=MAX_REQUESTS||ledger.attempts.some(a=>!['SUCCESS','FAILED'].includes(a.status)))throw fail('PREFLIGHT_BLOCKED');
  const last=ledger.attempts.at(-1);
  if(last&&(!Number.isFinite(Date.parse(last.startedAt))||now()-Date.parse(last.startedAt)<60000||['AUTH','CONFIG','RATE_LIMIT','MALFORMED_RESPONSE'].includes(last.code)))throw fail('PREFLIGHT_BLOCKED');
  const prepStarted=clock(),input=context??ledger.context??gameContext(),body=await prepareRequest(input),bodyHash=hash(body);
  if(ledger.requestSha256&&ledger.requestSha256!==bodyHash)throw fail('PREFLIGHT_BLOCKED');
  ledger.requestSha256=bodyHash;ledger.context??=input;
  attempt={ordinal:ledger.attempts.length+1,startedAt:new Date(now()).toISOString(),status:'RESERVED',timeoutMs,
   preparationMs:round(clock()-prepStarted),requestBytes:Buffer.byteLength(body),httpStatus:null,responseBytes:0,
   timing:{headersMs:null,firstBodyByteMs:null,bodyCompleteMs:null,parseCompleteMs:null,validationSettledMs:null,shapeValidationCompleteMs:null,totalMs:null},
   usage:null,costUsd:null,appliedToGame:false};
  ledger.attempts.push(attempt);ledger.remainingAuthorizedRequests=MAX_REQUESTS-ledger.attempts.length;save();
  const started=clock(),mark=name=>{if(!finished)attempt.timing[name]=round(clock()-started);};
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();if(reader)reader.cancel().catch(()=>{});reject(fail('TIMEOUT'));},timeoutMs);});
  const work=async()=>{
   const response=await fetchImpl(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},body,
    signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
   if(finished)return;attempt.httpStatus=response.status;mark('headersMs');
   if(Number(response.headers.get('content-length'))>MAX_BYTES||!response.body?.getReader)throw fail('MALFORMED_RESPONSE');
   reader=response.body.getReader();const chunks=[];let size=0;
   try{while(true){const part=await reader.read();if(finished)return;if(part.done)break;
    if(attempt.timing.firstBodyByteMs===null)mark('firstBodyByteMs');size+=part.value.byteLength;attempt.responseBytes=size;
    if(size>MAX_BYTES)throw fail('MALFORMED_RESPONSE');chunks.push(part.value);}}
   finally{if(!finished){reader.releaseLock();reader=undefined;}}
   mark('bodyCompleteMs');const bytes=Buffer.concat(chunks);
   let usage;
   const headers={'content-type':response.headers.get('content-type')||''};
   // Replay only cached bytes into the unchanged production parser. No second API call.
   const parser=createGeminiProvider({enabled:true,freeTierConfirmed:true,apiKey:'diagnostic-parser-fixture',maxRequests:1,
    fetchImpl:async()=>new Response(bytes,{status:response.status,headers})});
   let decision;try{decision=await parser.decide(input,controller.signal,{onUsage:value=>{usage=value;}});}finally{mark('validationSettledMs');}
   if(finished)return;mark('parseCompleteMs');attempt.usage=usage??null;
   const orders=[];let invalidShapes=0,unknownEnemies=0;const ids=new Set(input.enemies.map(e=>e.enemyId));
   for(const order of decision.orders){try{
    if(typeof order?.enemyId!=='string'||!order.enemyId||order.enemyId.length>128)throw Error();
    const clean=normalizeOrder(order,order.enemyId);orders.push(clean);if(!ids.has(clean.enemyId))unknownEnemies++;
   }catch{invalidShapes++;}}
   mark('shapeValidationCompleteMs');
   return {tacticalIntent:decision.tacticalIntent,orders,invalidOrderShapes:invalidShapes,unknownEnemies};
  };
  try{const decision=await Promise.race([work(),deadline]);if(clock()-started>timeoutMs)throw fail('TIMEOUT');
   Object.assign(attempt,{status:'SUCCESS',code:'ACCEPTED',decision});
  }catch(error){Object.assign(attempt,{status:'FAILED',code:['AUTH','CONFIG','NETWORK','RATE_LIMIT','TIMEOUT','MALFORMED_RESPONSE','SERVER_ERROR'].includes(error?.kind)?error.kind:'NETWORK'});}
  finally{attempt.timing.totalMs=round(clock()-started);finished=true;clearTimeout(timer);controller.abort();if(reader)reader.cancel().catch(()=>{});}
  save();
  return {ordinal:attempt.ordinal,status:attempt.status,code:attempt.code,httpStatus:attempt.httpStatus,timing:attempt.timing,
   usage:attempt.usage,orderCount:attempt.decision?.orders.length??null,remainingAuthorizedRequests:ledger.remainingAuthorizedRequests};
 }finally{finished=true;clearTimeout(timer);controller.abort();if(reader)reader.cancel().catch(()=>{});fs.closeSync(fd);fs.unlinkSync(lock);}
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args.length!==2||!args.includes('--run')||!args.includes('--free-tier-verified')){console.error('Explicit --run and --free-tier-verified required. No request sent.');process.exitCode=1;}
 else diagnose({apiKey:process.env.GEMINI_API_KEY,freeTierVerified:true,ledgerPath:path.resolve(__dirname,'../docs/ai-commander/measurements/latency-01.json')})
  .then(result=>{console.log(JSON.stringify(result));if(result.status!=='SUCCESS')process.exitCode=1;})
  .catch(()=>{console.error('PREFLIGHT_BLOCKED. Review local key, free tier and existing diagnostic ledger; no automatic retry.');process.exitCode=1;});
}
module.exports={diagnose,prepareRequest,gameContext,BATCH,MAX_REQUESTS,DEADLINE_MS};

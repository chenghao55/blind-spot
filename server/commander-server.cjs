'use strict';
const http=require('node:http');
const {getPublicAsset}=require('./static-assets.cjs');
const {validateDecisionRequest}=require('./request-schema.cjs');
const {createMockProvider}=require('../commander/mock-provider.js');
const {parseDecision}=require('../commander/order-validator.js');
const {classifyFailure}=require('../commander/failure-policy.js');
const {createRateLimiter}=require('./rate-limiter.cjs');
const MAX_BODY_BYTES=128*1024;
function createCommanderServer({provider=createMockProvider(),providerName,readTimeoutMs=5000,providerTimeoutMs=30000,publicOrigin='',trustProxy=false,rateLimiter=null}={}){
 if(typeof provider?.decide!=='function'||(providerName!==undefined&&!['mock','gemini'].includes(providerName))||![readTimeoutMs,providerTimeoutMs].every(n=>Number.isSafeInteger(n)&&n>0&&n<=60000))throw TypeError('server config');
 const repliedSockets=new WeakSet();
 const server=http.createServer({maxHeaderSize:8192,headersTimeout:10000,requestTimeout:Math.max(15000,readTimeoutMs+1000),keepAliveTimeout:1000},(req,res)=>{
  let settled=false,timer,requestId;const abort=new AbortController();
  const cleanup=()=>{clearTimeout(timer);abort.abort();};
  const bytes=(status,body,type,extra={})=>{
   if(settled||res.destroyed)return;settled=true;cleanup();

   repliedSockets.add(req.socket);
   res.writeHead(status,{'Content-Type':type,'Content-Length':body.length,
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Connection':'close',...extra});res.end(req.method==='HEAD'?undefined:body);
  };
  const reply=(status,body,extra={})=>bytes(status,Buffer.from(JSON.stringify(body)),'application/json; charset=utf-8',extra);
  const error=(status,code,extra={})=>reply(status,{...(requestId===undefined?{}:{requestId}),error:{code,...extra}},
   code==='RATE_LIMIT'&&extra.retryAfterMs!==undefined?{'Retry-After':String(Math.ceil(extra.retryAfterMs/1000))}:{});
  res.once('close',()=>{if(!settled){settled=true;cleanup();}});
  req.once('aborted',()=>{settled=true;cleanup();});req.on('error',()=>{settled=true;cleanup();});
  const host=req.headers.host;
  const pubUrl=publicOrigin?new URL(publicOrigin):null;
  const allowedHosts=[`127.0.0.1:${req.socket.localPort}`,`localhost:${req.socket.localPort}`,...(req.socket.localPort===80?['127.0.0.1','localhost']:[]),...(pubUrl?[pubUrl.host,pubUrl.hostname]:[])];
  if(!allowedHosts.includes(host))return error(421,'INVALID_HOST');
  const allowedOrigins=[`http://${host}`,...(pubUrl?[pubUrl.origin]:[])];
  const isApiRoute=req.url==='/api/commander/decide';
  const allowCrossSiteNav=Boolean(pubUrl)&&!isApiRoute&&['GET','HEAD'].includes(req.method);
  if(req.headers.origin!==undefined&&!allowedOrigins.includes(req.headers.origin)||
     (!allowCrossSiteNav&&req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])))return error(403,'ORIGIN_REJECTED');
  if(req.url!=='/api/commander/decide'){
   const asset=getPublicAsset(req.url);if(!asset)return error(404,'NOT_FOUND');
   if(!['GET','HEAD'].includes(req.method))return reply(405,{error:{code:'METHOD_NOT_ALLOWED'}},{Allow:'GET, HEAD'});
   return bytes(200,asset.body,asset.type);
  }
  if(req.method!=='POST')return reply(405,{error:{code:'METHOD_NOT_ALLOWED'}},{Allow:'POST'});
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'')||
     req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')return error(415,'UNSUPPORTED_MEDIA_TYPE');
  if(Number(req.headers['content-length'])>MAX_BODY_BYTES)return error(413,'BODY_TOO_LARGE');
  timer=setTimeout(()=>error(408,'TIMEOUT'),readTimeoutMs);
  let size=0;const chunks=[];
  req.on('data',chunk=>{
   if(settled)return;size+=chunk.length;
   if(size>MAX_BODY_BYTES){req.pause();error(413,'BODY_TOO_LARGE');return;}
   chunks.push(chunk);
  });
  req.once('end',()=>{
   if(settled)return;clearTimeout(timer);
   let input;try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{return error(400,'INVALID_JSON');}
   const request=validateDecisionRequest(input);if(!request.ok)return error(400,'INVALID_REQUEST');
   requestId=request.requestId;
   if(rateLimiter){
    const xff=trustProxy?req.headers['x-forwarded-for']:undefined;
    const ip=typeof xff==='string'&&xff.trim()?xff.split(',')[0].trim():(req.socket.remoteAddress||'unknown');
    const code=typeof req.headers['x-commander-code']==='string'?req.headers['x-commander-code']:'';
    const sessionId=typeof request.context?.scope?.sessionId==='string'?request.context.scope.sessionId:'';
    const limit=rateLimiter.check({ip,sessionId,code});
    if(!limit.ok)return error(limit.code==='RATE_LIMIT'?429:503,limit.code,limit.retryAfterMs===undefined?{}:{retryAfterMs:limit.retryAfterMs});
   }
   timer=setTimeout(()=>error(504,'TIMEOUT'),providerTimeoutMs);
   let usage;
   Promise.resolve().then(()=>settled?undefined:provider.decide(request.context,abort.signal,{onUsage:value=>{
    if(settled||!value||typeof value!=='object'||Array.isArray(value))return;
    const entries=Object.entries(value);
    if(entries.length&&entries.every(([k,v])=>['inputTokens','outputTokens','totalTokens'].includes(k)&&Number.isSafeInteger(v)&&v>=0))usage=Object.fromEntries(entries);
   }})).then(value=>{
    if(settled)return;
    const parsed=parseDecision(value);if(!parsed.ok)return error(502,'MALFORMED_RESPONSE');
    // Per-order invalidity belongs to independent live browser validation.
    reply(200,{requestId,decision:parsed.decision,...(providerName?{provider:providerName}:{}),...(usage?{usage}:{})});
   },reason=>{
    if(settled)return;const clean=classifyFailure(reason);
    const status={RATE_LIMIT:429,TIMEOUT:504,MALFORMED_RESPONSE:502}[clean.kind]||503;
    const code=['AUTH','CONFIG','BUDGET_EXHAUSTED','NETWORK','RATE_LIMIT','TIMEOUT','MALFORMED_RESPONSE','SERVER_ERROR'].includes(clean.kind)?clean.kind:'SERVER_ERROR';
    error(status,code,clean.retryAfterMs===undefined?{}:{retryAfterMs:clean.retryAfterMs});
   });
  });
 });
 server.maxConnections=32;server.maxHeadersCount=32;
 server.on('clientError',(_error,socket)=>{if(repliedSockets.has(socket)){socket.destroy();return;}if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');else socket.destroy();});
 return server;
}
function createConfiguredServer(env=process.env,options={}){
 const {loadCommanderConfig}=require('./config.cjs');
 const {createConfiguredProvider}=require('./providers.cjs');
 const config=loadCommanderConfig(env);
 const provider=createConfiguredProvider(config,options);
 const rateLimiter=createRateLimiter(config.rateLimits);
 return {config,server:createCommanderServer({provider,providerName:config.provider,readTimeoutMs:config.readTimeoutMs,providerTimeoutMs:config.providerTimeoutMs,publicOrigin:config.publicOrigin,trustProxy:config.trustProxy,rateLimiter})};
}
if(require.main===module){
 try{
  const {config,server}=createConfiguredServer();
  server.on('error',()=>{console.error('Commander server could not start.');process.exitCode=1;});
  server.listen(config.port,config.host,()=>console.log(`Commander ${config.provider} endpoint: http://${config.host}:${config.port}/api/commander/decide`));
 }catch{console.error('Commander server configuration error (CONFIG).');process.exitCode=1;}
}
module.exports={createCommanderServer,createConfiguredServer,MAX_BODY_BYTES};

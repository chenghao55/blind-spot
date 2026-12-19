'use strict';
const KEYS=Object.freeze(['COMMANDER_PROVIDER','COMMANDER_PORT','COMMANDER_READ_TIMEOUT_MS','COMMANDER_PROVIDER_TIMEOUT_MS','COMMANDER_MOCK_FIXTURE','COMMANDER_LIVE_ENABLED','COMMANDER_GEMINI_FREE_TIER_CONFIRMED','COMMANDER_GEMINI_MAX_REQUESTS']);
function configError(){return Object.assign(new Error('CONFIG'),{name:'CommanderConfigError',kind:'CONFIG'});}
function loadCommanderConfig(env=process.env){
 try{
  if(Object.keys(env).some(k=>k.startsWith('COMMANDER_')&&!KEYS.includes(k)))throw configError();
  const read=(key,fallback)=>env[key]===undefined?fallback:env[key];
  const integer=(key,fallback,max)=>{const v=read(key,String(fallback));if(typeof v!=='string'||!/^[1-9]\d*$/.test(v)||Number(v)>max)throw configError();return Number(v);};
  const provider=read('COMMANDER_PROVIDER','mock'),mockFixture=read('COMMANDER_MOCK_FIXTURE','');
  if(!['mock','off','gemini'].includes(provider)||typeof mockFixture!=='string'||mockFixture.length>1024||provider==='off'&&mockFixture)throw configError();
  const live=read('COMMANDER_LIVE_ENABLED','false'),free=read('COMMANDER_GEMINI_FREE_TIER_CONFIRMED','false');
  if(!['true','false'].includes(live)||!['true','false'].includes(free)||provider!=='gemini'&&(live!=='false'||free!=='false')||provider==='gemini'&&mockFixture||live==='true'&&free!=='true')throw configError();
  const gemini=provider==='gemini'?{liveEnabled:live==='true',freeTierConfirmed:free==='true',maxRequests:integer('COMMANDER_GEMINI_MAX_REQUESTS',30,30)}:{};
  return Object.freeze({...gemini,provider,host:'127.0.0.1',port:integer('COMMANDER_PORT',8787,65535),
   readTimeoutMs:integer('COMMANDER_READ_TIMEOUT_MS',5000,60000),providerTimeoutMs:integer('COMMANDER_PROVIDER_TIMEOUT_MS',30000,60000),mockFixture});
 }catch{throw configError();}
}
module.exports={loadCommanderConfig,configError,KEYS};

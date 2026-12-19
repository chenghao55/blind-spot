'use strict';
const KEYS=Object.freeze([
 'COMMANDER_PROVIDER','COMMANDER_HOST','COMMANDER_PORT','COMMANDER_PUBLIC_ORIGIN','COMMANDER_TRUST_PROXY',
 'COMMANDER_READ_TIMEOUT_MS','COMMANDER_PROVIDER_TIMEOUT_MS','COMMANDER_MOCK_FIXTURE',
 'COMMANDER_LIVE_ENABLED','COMMANDER_GEMINI_FREE_TIER_CONFIRMED','COMMANDER_GEMINI_MAX_REQUESTS',
 'COMMANDER_BYPASS_CODE','COMMANDER_IP_COOLDOWN_MS','COMMANDER_IP_MAX_PER_HOUR',
 'COMMANDER_GLOBAL_MAX_PER_HOUR','COMMANDER_GLOBAL_MAX_PER_DAY','COMMANDER_SESSION_MAX_REQUESTS'
]);
function configError(){return Object.assign(new Error('CONFIG'),{name:'CommanderConfigError',kind:'CONFIG'});}
function loadCommanderConfig(env=process.env){
 try{
  if(Object.keys(env).some(k=>k.startsWith('COMMANDER_')&&!KEYS.includes(k)))throw configError();
  const read=(key,fallback)=>env[key]===undefined?fallback:env[key];
  const integer=(key,fallback,max)=>{const v=read(key,String(fallback));if(typeof v!=='string'||!/^[1-9]\d*$/.test(v)||Number(v)>max)throw configError();return Number(v);};
  const nonNegInt=(key,fallback,max)=>{const v=read(key,String(fallback));if(typeof v!=='string'||!/^(0|[1-9]\d*)$/.test(v)||Number(v)>max)throw configError();return Number(v);};
  const provider=read('COMMANDER_PROVIDER','mock'),mockFixture=read('COMMANDER_MOCK_FIXTURE','');
  if(!['mock','off','gemini'].includes(provider)||typeof mockFixture!=='string'||mockFixture.length>1024||provider==='off'&&mockFixture)throw configError();
  const live=read('COMMANDER_LIVE_ENABLED','false'),free=read('COMMANDER_GEMINI_FREE_TIER_CONFIRMED','false');
  if(!['true','false'].includes(live)||!['true','false'].includes(free)||provider!=='gemini'&&(live!=='false'||free!=='false')||provider==='gemini'&&mockFixture||live==='true'&&free!=='true')throw configError();
  const host=read('COMMANDER_HOST','127.0.0.1');
  if(!['127.0.0.1','0.0.0.0'].includes(host))throw configError();
  const portRaw=env.COMMANDER_PORT!==undefined?env.COMMANDER_PORT:(env.PORT!==undefined?env.PORT:'8787');
  if(typeof portRaw!=='string'||!/^[1-9]\d*$/.test(portRaw)||Number(portRaw)>65535)throw configError();
  const port=Number(portRaw);
  const publicOriginRaw=read('COMMANDER_PUBLIC_ORIGIN','');
  let publicOrigin='';
  if(publicOriginRaw){
   const u=new URL(publicOriginRaw);
   if(!['http:','https:'].includes(u.protocol)||u.pathname!=='/'||u.search||u.hash||u.username||u.password)throw configError();
   publicOrigin=u.origin;
  }
  const trustProxyRaw=read('COMMANDER_TRUST_PROXY','false');
  if(!['true','false'].includes(trustProxyRaw))throw configError();
  const bypassCode=read('COMMANDER_BYPASS_CODE','');
  if(typeof bypassCode!=='string'||bypassCode.length>256)throw configError();
  const rateLimits=Object.freeze({
   ipCooldownMs:nonNegInt('COMMANDER_IP_COOLDOWN_MS',10000,3600000),
   ipMaxPerHour:nonNegInt('COMMANDER_IP_MAX_PER_HOUR',30,10000),
   globalMaxPerHour:nonNegInt('COMMANDER_GLOBAL_MAX_PER_HOUR',120,100000),
   globalMaxPerDay:nonNegInt('COMMANDER_GLOBAL_MAX_PER_DAY',500,1000000),
   sessionMaxRequests:nonNegInt('COMMANDER_SESSION_MAX_REQUESTS',45,10000),
   bypassCode
  });
  const gemini=provider==='gemini'?{liveEnabled:live==='true',freeTierConfirmed:free==='true',maxRequests:integer('COMMANDER_GEMINI_MAX_REQUESTS',45,45)}:{};
  return Object.freeze({...gemini,provider,host,port,publicOrigin,trustProxy:trustProxyRaw==='true',rateLimits,
   readTimeoutMs:integer('COMMANDER_READ_TIMEOUT_MS',5000,60000),providerTimeoutMs:integer('COMMANDER_PROVIDER_TIMEOUT_MS',30000,60000),mockFixture});
 }catch{throw configError();}
}
module.exports={loadCommanderConfig,configError,KEYS};

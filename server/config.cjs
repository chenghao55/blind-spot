'use strict';
const KEYS=Object.freeze(['COMMANDER_PROVIDER','COMMANDER_PORT','COMMANDER_READ_TIMEOUT_MS','COMMANDER_PROVIDER_TIMEOUT_MS','COMMANDER_MOCK_FIXTURE']);
function configError(){return Object.assign(new Error('CONFIG'),{name:'CommanderConfigError',kind:'CONFIG'});}
function loadCommanderConfig(env=process.env){
 try{
  if(Object.keys(env).some(k=>k.startsWith('COMMANDER_')&&!KEYS.includes(k)))throw configError();
  const read=(key,fallback)=>env[key]===undefined?fallback:env[key];
  const integer=(key,fallback,max)=>{const v=read(key,String(fallback));if(typeof v!=='string'||!/^[1-9]\d*$/.test(v)||Number(v)>max)throw configError();return Number(v);};
  const provider=read('COMMANDER_PROVIDER','mock'),mockFixture=read('COMMANDER_MOCK_FIXTURE','');
  if(!['mock','off'].includes(provider)||typeof mockFixture!=='string'||mockFixture.length>1024||provider==='off'&&mockFixture)throw configError();
  return Object.freeze({provider,host:'127.0.0.1',port:integer('COMMANDER_PORT',8787,65535),
   readTimeoutMs:integer('COMMANDER_READ_TIMEOUT_MS',5000,60000),providerTimeoutMs:integer('COMMANDER_PROVIDER_TIMEOUT_MS',10000,60000),mockFixture});
 }catch{throw configError();}
}
module.exports={loadCommanderConfig,configError,KEYS};

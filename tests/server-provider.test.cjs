'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {spawnSync}=require('node:child_process');
const {loadCommanderConfig}=require('../server/config.cjs');
const {createConfiguredProvider,MAX_FIXTURE_BYTES}=require('../server/providers.cjs');
const {SECTIONS,COMMANDER_PROMPT,createPromptRequest}=require('../server/commander-prompt.cjs');
const {createConfiguredServer}=require('../server/commander-server.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
const root=path.resolve(__dirname,'..');
const configError=e=>e.kind==='CONFIG'&&e.message==='CONFIG';
function scratch(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blind-spot-provider-'));t.after(()=>{for(const name of ['fixture.json','fixture.txt'])if(fs.existsSync(path.join(dir,name)))fs.unlinkSync(path.join(dir,name));fs.rmdirSync(dir);});return dir;}
function context(){const m=createCurrentState({sessionId:'s',floorEpoch:'f',floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[]});return buildCommanderContext(m).context;}
async function serve(t,env,options){const app=createConfiguredServer(env,options);await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(0,app.config.host,resolve);});t.after(async()=>{app.server.closeAllConnections();await new Promise(resolve=>app.server.close(resolve));});return app.server.address().port;}
function post(port){return new Promise((resolve,reject)=>{const body=JSON.stringify({requestId:'fixture',context:context()});const req=http.request({hostname:'127.0.0.1',port,path:'/api/commander/decide',method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode,json:JSON.parse(text)}));});req.on('error',reject);req.end(body);});}
test('configuration whitelists offline options, freezes defaults and ignores unrelated credential values',()=>{
 const a=loadCommanderConfig({UNRELATED_API_KEY:'test-only-secret'});assert.deepEqual(a,{provider:'mock',host:'127.0.0.1',port:8787,readTimeoutMs:5000,providerTimeoutMs:30000,mockFixture:''});assert.ok(Object.isFrozen(a));assert.equal(JSON.stringify(a).includes('secret'),false);
 const b=loadCommanderConfig({COMMANDER_PROVIDER:'mock',COMMANDER_PORT:'9000',COMMANDER_READ_TIMEOUT_MS:'250',COMMANDER_PROVIDER_TIMEOUT_MS:'60000',COMMANDER_MOCK_FIXTURE:'fixture.json'});assert.equal(b.port,9000);assert.equal(b.mockFixture,'fixture.json');
 const app=createConfiguredServer({COMMANDER_READ_TIMEOUT_MS:'60000'});assert.ok(app.server.requestTimeout>60000);assert.equal(app.server.listening,false);
});
test('unsupported providers, host/unknown overrides, invalid ranges and incompatible off fixture fail closed',()=>{
 for(const env of [{COMMANDER_PROVIDER:'openai'},{COMMANDER_PROVIDER:''},{COMMANDER_HOST:'0.0.0.0'},{COMMANDER_API_KEY:'private'},
 {COMMANDER_PORT:'0'},{COMMANDER_PORT:'65536'},{COMMANDER_PORT:'1.5'},{COMMANDER_PORT:' 8787'},
 {COMMANDER_READ_TIMEOUT_MS:'-1'},{COMMANDER_PROVIDER_TIMEOUT_MS:'60001'},{COMMANDER_PROVIDER:'off',COMMANDER_MOCK_FIXTURE:'private.json'}])assert.throws(()=>loadCommanderConfig(env),configError);
});
test('six fixed prompt sections describe audited mechanics, information boundary and exact partial-update contract',()=>{
 assert.deepEqual(SECTIONS.map(s=>s.title),['Role','Objective','World Rules','Information Constraints','Available Orders','Output Schema']);
 assert.equal(SECTIONS[1].text,'Prevent the player from escaping the current floor.');
 for(const term of ['three floors','25 rooms','[0,300)','120-degree','range 300','no task queue','Graph','radius','no provider conversation memory']){
  assert.ok(COMMANDER_PROMPT.toLowerCase().includes(term.toLowerCase()),term);
 }
 for(const type of ['MOVE','SEARCH','GUARD','INVESTIGATE','PATROL','IDLE'])assert.ok(SECTIONS[4].text.includes(type));
 assert.ok(SECTIONS[3].text.includes('HP, inventory'));assert.ok(SECTIONS[5].text.includes('500'));assert.ok(SECTIONS[4].text.includes('Empty orders are legal'));
 const c=context(),input=createPromptRequest(c);assert.equal(input.system,COMMANDER_PROMPT);assert.equal(input.context,c);assert.ok(Object.isFrozen(input));assert.ok(Object.isFrozen(SECTIONS[0]));
});
test('configured mock consumes copied explicit fixtures, preserves per-order errors and honors pre-abort',async t=>{
 const dir=scratch(t),file=path.join(dir,'fixture.json');const decisions=[{tacticalIntent:'fixture',orders:[{enemyId:'e',type:'IDLE',target:null},{enemyId:'other',type:'INVALID',target:null}]},{tacticalIntent:'',orders:[]}];
 fs.writeFileSync(file,JSON.stringify(decisions));const provider=createConfiguredProvider(loadCommanderConfig({COMMANDER_MOCK_FIXTURE:'fixture.json'}),{baseDir:dir});
 fs.writeFileSync(file,'[]');const abort=new AbortController();abort.abort();await assert.rejects(provider.decide(context(),abort.signal),e=>e.kind==='CANCELLED');
 assert.deepEqual(await provider.decide(context()),decisions[0]);assert.deepEqual(await provider.decide(context()),decisions[1]);assert.deepEqual(await provider.decide(context()),{tacticalIntent:'',orders:[]});
 assert.deepEqual(await createConfiguredProvider(loadCommanderConfig({})).decide(new Proxy({}, {get(){throw Error('world read')}})),{tacticalIntent:'',orders:[]});
});
test('invalid, oversized or unsupported fixture files expose only fixed CONFIG without filesystem details',t=>{
 const dir=scratch(t),file=path.join(dir,'fixture.json'),cfg=loadCommanderConfig({COMMANDER_MOCK_FIXTURE:'fixture.json'});
 for(const data of ['private raw text','null','{}','[{}]',JSON.stringify(Array(129).fill({tacticalIntent:'',orders:[]})),Buffer.from([255]),' '.repeat(MAX_FIXTURE_BYTES+1)]){
  fs.writeFileSync(file,data);assert.throws(()=>createConfiguredProvider(cfg,{baseDir:dir}),configError);
 }
 assert.throws(()=>createConfiguredProvider({...cfg,mockFixture:'missing.json'},{baseDir:dir}),configError);
 fs.writeFileSync(path.join(dir,'fixture.txt'),'[]');assert.throws(()=>createConfiguredProvider({...cfg,mockFixture:'fixture.txt'},{baseDir:dir}),configError);
 assert.throws(()=>createConfiguredProvider({...cfg,provider:'live'},{baseDir:dir}),configError);
});
test('configured HTTP factory serves mock fixture and off without external API or a key',async t=>{
 const dir=scratch(t);fs.writeFileSync(path.join(dir,'fixture.json'),JSON.stringify([{tacticalIntent:'explicit fixture',orders:[]}]));
 const port=await serve(t,{COMMANDER_MOCK_FIXTURE:'fixture.json'},{baseDir:dir});assert.deepEqual((await post(port)).json,{requestId:'fixture',decision:{tacticalIntent:'explicit fixture',orders:[]}});
 assert.equal((await post(port)).json.decision.tacticalIntent,'');
 const off=await serve(t,{COMMANDER_PROVIDER:'off'}),response=await post(off);assert.equal(response.status,503);assert.equal(response.json.error.code,'CONFIG');
 await assert.rejects(createConfiguredProvider(loadCommanderConfig({COMMANDER_PROVIDER:'off'})).decide(context()),configError);
});
test('environment example loads with built-in Node; CLI configuration errors are redacted and env files ignored',()=>{
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('COMMANDER_')));env.UNRELATED_API_KEY='test-only-secret';
 const example=spawnSync(process.execPath,['--env-file=.env.example','-e',"console.log(JSON.stringify(require('./server/config.cjs').loadCommanderConfig()))"],{cwd:root,env,encoding:'utf8'});
 assert.equal(example.status,0,example.stderr);assert.equal(JSON.parse(example.stdout).provider,'mock');assert.equal(example.stdout.includes('secret'),false);
 const bad=spawnSync(process.execPath,['server/commander-server.cjs'],{cwd:root,env:{...env,COMMANDER_PROVIDER:'test-only-private-value'},encoding:'utf8'});assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.equal(bad.stderr.trim(),'Commander server configuration error (CONFIG).');
 const ignored=spawnSync('git',['check-ignore','--stdin'],{cwd:root,input:'.env.local\nserver/.env.test\n.env.example\n',encoding:'utf8'});assert.equal(ignored.status,0);assert.equal(ignored.stdout.includes('.env.example'),false);assert.ok(ignored.stdout.includes('.env.local'));assert.ok(ignored.stdout.includes('server/.env.test'));
});

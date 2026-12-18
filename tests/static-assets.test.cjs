'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createCommanderServer}=require('../server/commander-server.cjs');
const {publicPaths}=require('../server/static-assets.cjs');
async function start(t){let calls=0;const server=createCommanderServer({provider:{decide:async()=>{calls++;return {tacticalIntent:'',orders:[]};}}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});return {port:server.address().port,calls:()=>calls};}
function get(port,path,method='GET',headers={}){return new Promise((resolve,reject)=>{http.request({hostname:'127.0.0.1',port,path,method,headers},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));}).on('error',reject).end();});}
test('static allowlist serves game, every referenced script and local audio with correct MIME and HEAD',async t=>{
 const app=await start(t),page=await get(app.port,'/');assert.equal(page.status,200);assert.ok(page.headers['content-type'].startsWith('text/html'));
 const html=page.body.toString('utf8');assert.ok(html.includes('commander-http'));const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>'/'+m[1]);assert.equal(scripts.length,17);
 for(const route of publicPaths){const r=await get(app.port,route);assert.equal(r.status,200,route);assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['x-content-type-options'],'nosniff');if(route.endsWith('.js')){assert.ok(r.headers['content-type'].startsWith('application/javascript'));assert.equal(r.body.includes(Buffer.from('COMMANDER_MOCK_FIXTURE')),false);}}
 for(const script of scripts)assert.ok(publicPaths.includes(script));
 const head=await get(app.port,'/index.html','HEAD');assert.equal(head.status,200);assert.equal(head.body.length,0);assert.equal(Number(head.headers['content-length']),page.body.length);
 assert.equal((await get(app.port,'/index.html?v=1')).status,200);assert.equal((await get(app.port,'/','GET',{'Sec-Fetch-Site':'cross-site'})).status,403);assert.equal(app.calls(),0);
});
test('private server, env, git, tests/docs and traversal routes never become static files',async t=>{
 const app=await start(t);
 for(const route of ['/.env','/.env.local','/.env.example','/.git/config','/server/config.cjs','/server/commander-prompt.cjs','/server/fixtures/mock-decisions.example.json','/tests/baseline.test.cjs','/docs/ai-commander/SPEC.md','/docs/ai-commander/measurements/m12-2.json','/tools/measure-commander.cjs','/tests/helpers/game-harness.cjs','/assets/../.env.local','/%2e%2e/.env','/commander/../server/config.cjs'])assert.equal((await get(app.port,route)).status,404,route);
 assert.equal((await get(app.port,'/','POST')).status,405);
 assert.equal((await get(app.port,'/','GET',{Origin:'http://evil.invalid'})).status,403);assert.equal(app.calls(),0);
});

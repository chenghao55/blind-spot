'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {renderSettlement}=require('../commander/settlement-view.js');
const log=()=>({closed:true,result:'GAME_OVER',floors:[{floorEpoch:'a',floorId:3},{floorEpoch:'b',floorId:2}],accepted:10,dropped:2,records:[],diagnostics:[]});
const record=(kind,data,floorEpoch='a',timestamp=100)=>({kind,data,floorEpoch,timestamp});
const start=(id,floor='a')=>record('REQUEST_STARTED',{requestId:id,context:{mission:'authorized'}},floor);
const end=(id,floor='a',extra={})=>record('REQUEST_FINISHED',{requestId:id,ok:true,code:'ACCEPTED',durationMs:125,decision:{tacticalIntent:'hold',orders:[]},outcomes:[{status:'APPLIED'},{status:'REJECTED'}],usage:null,...extra},floor);

test('settlement reports retained statistics, wall latency, partial usage and coded failures',()=>{
 const l=log();l.diagnostics=[start('r'),end('r'),end('x','b',{ok:false,code:'CANCELLED',durationMs:375,outcomes:[],usage:{inputTokens:5}})];
 const html=renderSettlement(l);
 for(const s of ['250 ms','1 / 1','1 / 0 / 1','5 / 未知 / 未知','CANCELLED','捨棄 2','第 2 段 / 2F','缺少開始紀錄'])assert.ok(html.includes(s),s);
 assert.equal((html.match(/<details open/g)||[]).length,0);
 assert.equal(JSON.stringify(l).includes('250 ms'),false);
});

test('settlement escapes model text and all dynamic IDs including serialized JSON',()=>{
 const l=log(),attack='<img src=x onerror="alert(1)">';l.floors[0].floorId=attack;
 l.diagnostics=[start(attack),end(attack,'a',{decision:{tacticalIntent:attack,orders:[]}})];
 const html=renderSettlement(l);assert.equal(html.includes('<img'),false);assert.ok(html.includes('&lt;img'));assert.ok(html.includes('&quot;'));assert.equal(html.includes('<script'),false);
});

test('settlement pairs request identity per floor and shows retained reports and state history',()=>{
 const l=log();l.diagnostics=[start('same'),end('same','b'),record('AGENT_STATE',{current:{enemyId:'e',behavior:'COMBAT'}})];
 l.records=[{floorEpoch:'a',timestamp:90,payload:{type:'PLAYER_SPOTTED',enemyId:'e'}}];
 const html=renderSettlement(l);
 for(const s of ['保留 2 組','缺少開始紀錄','缺少結束紀錄','PLAYER_SPOTTED','AGENT_STATE','COMBAT'])assert.ok(html.includes(s),s);
});

test('settlement bounds visible event and decision bodies and labels truncation',()=>{
 const l=log();for(let i=0;i<100;i++){l.records.push({floorEpoch:'a',timestamp:i,payload:{type:'SOUND_DETECTED',padding:'x'.repeat(3000)}});l.diagnostics.push(start('request'+i),end('request'+i,'a',{decision:{tacticalIntent:'x'.repeat(10000)}}));}
 const html=renderSettlement(l);assert.ok(html.includes('最近 60 筆'));assert.ok(html.includes('最近 20 組'));assert.ok(html.includes('顯示已截斷'));assert.ok(html.length<350000);assert.equal(html.includes('· request0 ·'),false);assert.ok(html.includes('· request99 ·'));
});

test('settlement has empty/off handling and never reveals an unclosed session',()=>{
 assert.match(renderSettlement(null),/未啟用/);
 const l=log();l.closed=false;l.diagnostics=[end('private')];assert.equal(renderSettlement(l).includes('private'),false);
 l.closed=true;l.diagnostics=[];const html=renderSettlement(l);assert.ok(html.includes('無資料'));assert.ok(html.includes('未知 / 未知 / 未知'));assert.ok(html.includes('保留 0 組'));
});

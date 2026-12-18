'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionLog } = require('../commander/session-log.js');
const { createReportBus } = require('../commander/report-bus.js');
const floor = (floorEpoch = 'f', startedAt = 0) => ({ floorEpoch, floorId: '1', enemyIds: ['e'], startedAt });
const report = (eventId = '1', floorEpoch = 'f') => ({ sessionId: 's', floorEpoch, enemyId: 'e', eventId,
  timestamp: 10, payload: { type: 'SOUND_DETECTED', clue: { clueId: 'c', soundType: 'DASH', detectedAt: 9,
    estimatedPosition: { roomId: '0', x: 20, y: 30 } } } });

test('session diagnostics retain copied authorized events across floors, reject stale data and seal', () => {
  const log = createSessionLog({ sessionId: 's' });
  assert.equal(log.beginFloor(floor()), 'ACCEPTED');
  const r = report(); r.secret = 'private'; r.payload.clue.trueSource = { x: 1, y: 2 };
  assert.equal(log.appendReport(r), 'ACCEPTED');
  r.payload.clue.estimatedPosition.x = 99;
  assert.equal(log.appendReport(r), 'DUPLICATE');
  assert.equal(log.appendReport({ ...report('2'), enemyId: 'unknown' }), 'UNKNOWN_ENEMY');
  assert.equal(log.appendReport({ ...report('2'), timestamp: 1 }), 'INVALID_REPORT');
  assert.equal(log.beginFloor(floor('next', 10)), 'ACCEPTED');
  assert.equal(log.appendReport(report('late')), 'STALE_SCOPE');
  assert.equal(log.appendReport(report('1', 'next')), 'ACCEPTED');
  assert.equal(log.beginFloor(floor()), 'STALE_SCOPE');
  const snapshot = log.snapshot();
  assert.equal(snapshot.schemaVersion, 1); assert.equal(snapshot.floors.length, 2);
  assert.equal(snapshot.records[0].payload.clue.estimatedPosition.x, 20);
  assert.equal(JSON.stringify(snapshot).includes('private'), false);
  assert.equal(JSON.stringify(snapshot).includes('trueSource'), false);
  snapshot.records[0].payload.clue.estimatedPosition.x = 200;
  snapshot.floors[0].floorId = 'changed';
  assert.equal(log.snapshot().floors[0].floorId, '1');
  assert.equal(log.snapshot().records[0].payload.clue.estimatedPosition.x, 20);
  log.close();
  assert.equal(log.appendReport(report('3', 'next')), 'STALE_SCOPE');
  assert.equal(log.beginFloor(floor('third')), 'STALE_SCOPE');
  const fresh = createSessionLog({ sessionId: 'new' }); fresh.beginFloor(floor());
  assert.equal(fresh.appendReport(report()), 'STALE_SCOPE');
  assert.equal(fresh.snapshot().records.length, 0);
});

test('diagnostics bound record count, UTF-8 bytes and metadata with explicit drop accounting', () => {
  const log = createSessionLog({ sessionId: 's', maxRecords: 2, maxBytes: 2048 });
  log.beginFloor(floor());
  for (let i = 0; i < 5; i++) assert.equal(log.appendReport(report(String(i))), 'ACCEPTED');
  assert.deepEqual(log.snapshot().records.map(r => r.eventId), ['3', '4']);
  assert.equal(log.snapshot().dropped, 3);
  assert.equal(log.appendReport(report('4')), 'DUPLICATE');
  // Dedupe covers the bounded retained window, without unbounded ID storage.
  assert.equal(log.appendReport(report('0')), 'ACCEPTED');
  const huge = report('huge'); huge.payload.clue.clueId = '漢😀'.repeat(500);
  const before = log.snapshot();
  assert.equal(log.appendReport(huge), 'CAPACITY');
  assert.deepEqual(log.snapshot().records, before.records);
  assert.equal(log.snapshot().dropped, before.dropped + 1);
  const byteLog = createSessionLog({ sessionId: 's', maxBytes: 1024 });
  byteLog.beginFloor(floor());
  for (let i = 0; i < 50; i++) {
    const r = report(String(i)); r.payload.clue.clueId = '漢😀'.repeat(20);
    assert.equal(byteLog.appendReport(r), 'ACCEPTED');
    assert.ok(Buffer.byteLength(JSON.stringify(byteLog.snapshot()), 'utf8') <= 1024);
  }
  assert.ok(byteLog.snapshot().dropped > 0);
  let capacity;
  for (let i = 0; i < 100; i++) {
    capacity = byteLog.beginFloor(floor(`floor-${i}`, 10));
    if (capacity === 'CAPACITY') break;
  }
  assert.equal(capacity, 'CAPACITY');
  assert.ok(Buffer.byteLength(JSON.stringify(byteLog.snapshot()), 'utf8') <= 1024);
  assert.ok(byteLog.snapshot().floors.some(f => f.floorEpoch === 'f'));
  for (const config of [{ maxRecords: 0 }, { maxRecords: 5001 }, { maxBytes: 1023 }, { maxBytes: 8388609 }])
    assert.throws(() => createSessionLog({ sessionId: 's', ...config }), TypeError);
});

test('report transport and diagnostic sink independently consume every typed report family', () => {
  const log = createSessionLog({ sessionId: 's' }); log.beginFloor(floor());
  const bus = createReportBus({ sessionId: 's', floorEpoch: 'f', enemyIds: ['e'] });
  const observation = { position: { roomId: '0', x: 1, y: 2 }, observedAt: 9 };
  const payloads = [
    ...['PLAYER_SPOTTED', 'PLAYER_POSITION_UPDATED'].map(type => ({ type, observation })),
    { type: 'PLAYER_LOST', lastKnown: observation }, report().payload,
    { type: 'ENEMY_DAMAGED', previousHp: 20, currentHp: 0 }, { type: 'ENEMY_DIED' },
    { type: 'TASK_COMPLETED', taskId: 't', orderType: 'MOVE' },
    { type: 'TASK_FAILED', taskId: 't', reason: 'STUCK' },
    { type: 'LOCAL_SEARCH_COMPLETED', result: 'TIMED_OUT' },
    { type: 'SOUND_INVESTIGATION_COMPLETED', result: 'COMPLETED', clueId: 'c' }
  ];
  payloads.forEach((payload, i) => assert.equal(bus.publish({ ...report(String(i)), payload }), 'ACCEPTED'));
  for (const r of bus.takeReports()) assert.equal(log.appendReport(r), 'ACCEPTED');
  assert.equal(log.snapshot().records.length, payloads.length);
  assert.equal(bus.takeReports().length, 0);
});


const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
function context(){const m=createCurrentState({sessionId:'s',floorEpoch:'f',snapshotAt:10,
 floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[{enemyId:'e',position:{roomId:'0',x:150,y:150},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}]});return structuredClone(buildCommanderContext(m).context);}
const diagnostic=(kind,data,recordId='1',floorEpoch='f')=>({recordId,sessionId:'s',floorEpoch,timestamp:10,kind,data});
const state=()=>({enemyId:'e',hp:50,alive:true,behavior:'ASSIGNED_TASK',task:{taskId:'t',order:{enemyId:'e',type:'IDLE',target:null},status:'EXECUTING',progress:{secret:'private'}}});
test('request diagnostics copy whitelisted contexts and outputs, redact raw metadata and retain optional usage',()=>{
 const log=createSessionLog({sessionId:'s'});log.beginFloor(floor());
 const c=context();c.player.hp=99;c.inventory=['private'];c.debug={authorization:'private'};
 const start=diagnostic('REQUEST_STARTED',{requestId:'r',transport:'http',context:c,headers:{authorization:'private'}});
 assert.equal(log.appendDiagnostic(start),'ACCEPTED');c.enemies[0].hp=0;
 const decision={tacticalIntent:'intent',orders:[{enemyId:'e',type:'IDLE',target:null},{enemyId:'unknown',type:'MOVE',target:{secret:'private'}}]};
 const end=diagnostic('REQUEST_FINISHED',{requestId:'r',ok:true,code:'ACCEPTED',durationMs:12,decision,
 outcomes:[{index:0,enemyId:'e',status:'APPLIED',taskId:'t'},{index:1,enemyId:'unknown',status:'REJECTED',code:'UNKNOWN_ENEMY',raw:'private'}],usage:{inputTokens:2,outputTokens:3,totalTokens:5},rawError:'private'},'2');
 assert.equal(log.appendDiagnostic(end),'ACCEPTED');decision.orders[0].type='GUARD';
 const snap=log.snapshot();assert.equal(snap.diagnostics[0].data.context.enemies[0].hp,50);assert.equal(snap.diagnostics[1].data.usage.totalTokens,5);
 assert.deepEqual(snap.diagnostics[1].data.decision.orders[1],{index:1,invalid:true});assert.equal(JSON.stringify(snap).includes('private'),false);assert.equal(Object.hasOwn(snap.diagnostics[0].data.context.player,'hp'),false);
 snap.diagnostics[1].data.usage.totalTokens=99;assert.equal(log.snapshot().diagnostics[1].data.usage.totalTokens,5);
 assert.equal(log.appendDiagnostic(end),'DUPLICATE');
});
test('state/retry/control/lifecycle/error records retain fixed fields and reject malformed diagnostics atomically',()=>{
 const log=createSessionLog({sessionId:'s'});log.beginFloor(floor());
 const records=[['AGENT_STATE',{previous:null,current:state(),raw:'private'}],['RETRY_STATE',{kind:'NETWORK',failures:1,retryAt:2000,suspended:false,raw:'private'}],
 ['CONTROL',{mode:'mock',transport:'http',automatic:true,apiKey:'private'}],['FLOOR_ENDED',{reason:'FLOOR_CHANGED',raw:'private'}],['ERROR',{code:'INVALID_CONTEXT',stage:'CONTEXT',message:'private'}]];
 records.forEach(([kind,data],i)=>assert.equal(log.appendDiagnostic(diagnostic(kind,data,String(i))),'ACCEPTED'));
 assert.equal(JSON.stringify(log.snapshot()).includes('private'),false);assert.equal(Object.hasOwn(log.snapshot().diagnostics[0].data.current.task,'progress'),false);
 const before=log.snapshot();
 for(const [kind,data] of [['UNKNOWN',{}],['AGENT_STATE',{previous:null,current:{...state(),enemyId:'missing'}}],['RETRY_STATE',{kind:'raw secret',failures:1,retryAt:0,suspended:true}],['ERROR',{stage:'CONTEXT',code:'raw secret'}]])assert.equal(log.appendDiagnostic(diagnostic(kind,data,'bad')),'INVALID_DIAGNOSTIC');
 assert.deepEqual(log.snapshot(),before);
});
test('cross-floor diagnostic retention, scope rejection and final result are sealed independently of a new session',()=>{
 const log=createSessionLog({sessionId:'s'});log.beginFloor(floor());
 log.appendDiagnostic(diagnostic('ERROR',{code:'NETWORK',stage:'ADMISSION'}));log.beginFloor(floor('next',10));
 assert.equal(log.appendDiagnostic(diagnostic('ERROR',{code:'NETWORK',stage:'ADMISSION'},'late')),'STALE_SCOPE');
 assert.equal(log.appendDiagnostic(diagnostic('CONTROL',{mode:'off',transport:'local',automatic:false},'next','next')),'ACCEPTED');
 assert.equal(log.snapshot().diagnostics.length,2);assert.equal(log.snapshot().floors.length,2);
 log.close('VICTORY');log.close('RESTART');assert.equal(log.snapshot().result,'VICTORY');assert.ok(Number.isFinite(Date.parse(log.snapshot().startedAt)));
 assert.equal(log.appendDiagnostic(diagnostic('CONTROL',{mode:'off',transport:'local',automatic:false},'last','next')),'STALE_SCOPE');
 assert.equal(createSessionLog({sessionId:'new'}).snapshot().diagnostics.length,0);
});
test('reports and diagnostics share count/UTF-8 budgets, with safe oversize rejection and copied snapshots',()=>{
 const log=createSessionLog({sessionId:'s',maxRecords:2,maxBytes:2048});log.beginFloor(floor());log.appendReport(report());
 for(let i=0;i<5;i++)assert.equal(log.appendDiagnostic(diagnostic('CONTROL',{mode:'mock',transport:'local',automatic:false},String(i))),'ACCEPTED');
 assert.equal(log.snapshot().records.length,0);assert.equal(log.snapshot().diagnostics.length,2);assert.equal(log.snapshot().dropped,4);
 const tiny=createSessionLog({sessionId:'s',maxBytes:1024});tiny.beginFloor(floor());tiny.appendReport(report());const before=tiny.snapshot();const c=context();c.previousTacticalIntent='漢'.repeat(500);
 assert.equal(tiny.appendDiagnostic(diagnostic('REQUEST_STARTED',{requestId:'r',transport:'local',context:c})),'CAPACITY');assert.deepEqual(tiny.snapshot().records,before.records);
 assert.ok(Buffer.byteLength(JSON.stringify(tiny.snapshot()))<=1024);
});
test('malformed decision bodies are never retained and invalid usage/context scope rejects without mutation',()=>{
 const log=createSessionLog({sessionId:'s'});log.beginFloor(floor());
 const data={requestId:'r',ok:false,code:'INVALID_ENVELOPE',durationMs:1,decision:{secret:'private'},outcomes:[]};
 assert.equal(log.appendDiagnostic(diagnostic('REQUEST_FINISHED',data)),'ACCEPTED');assert.equal(log.snapshot().diagnostics[0].data.decision,null);assert.equal(log.snapshot().diagnostics[0].data.usage,null);
 for(const usage of [{totalTokens:-1},{authorization:'private'}])assert.equal(log.appendDiagnostic(diagnostic('REQUEST_FINISHED',{...data,usage},'bad')),'INVALID_DIAGNOSTIC');
 const c=context();c.floorEpoch='old';assert.equal(log.appendDiagnostic(diagnostic('REQUEST_STARTED',{requestId:'r',transport:'http',context:c},'scope')),'INVALID_DIAGNOSTIC');
 assert.equal(JSON.stringify(log.snapshot()).includes('private'),false);
});

test('session timestamps cannot exceed the header budget and empty usage remains unavailable',()=>{
 for(const startedAt of ['not a date','2026-12-18','2026-12-18T00:00:00.000Z'+' '.repeat(2000)])assert.throws(()=>createSessionLog({sessionId:'s',startedAt}),TypeError);
 const log=createSessionLog({sessionId:'s'});log.beginFloor(floor());
 assert.equal(log.appendDiagnostic(diagnostic('REQUEST_FINISHED',{requestId:'r',ok:true,code:'ACCEPTED',durationMs:0,decision:{tacticalIntent:'',orders:[]},outcomes:[],usage:{}})),'ACCEPTED');
 assert.equal(log.snapshot().diagnostics[0].data.usage,null);
});

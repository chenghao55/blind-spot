'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {measure}=require('../tools/measure-commander.cjs');
const recorded=require('../docs/ai-commander/measurements/m12-2.json');

test('offline calibration repeats seeded measurements and keeps selected bounds under candidate workloads',async()=>{
 const r=await measure();
 // The tracked data must be regenerated/reviewed when an actual experiment changes.
 assert.deepEqual(r,recorded);
 assert.equal(r.navigation.length,51);
 assert.deepEqual(r.visualBoundary.map(x=>x.visible),[true,true,false,true,false,false]);
 for(const row of r.navigation){assert.equal(row.status,'ARRIVED');assert.equal(row.collisions,0);assert.ok(row.error<=row.arrival+.001);assert.ok(row.ticks<12000);}
 const normal=(type,distance)=>r.hearing.find(x=>x.type===type&&x.distance===distance&&x.threshold===.1&&x.sigmaSpan===78&&x.occlusion==='none');
 assert.equal(normal('SPRINT',300).detected,0);
 assert.ok(normal('SPRINT',60).meanError<normal('SPRINT',180).meanError);
 assert.ok(normal('GUNFIRE',60).meanError<normal('GUNFIRE',300).meanError);
 assert.equal(r.hearing.find(x=>x.occlusion==='hard').detected,0);
 for(const row of r.vision){assert.equal(row.spotted,1);assert.equal(row.lossAtMs,2020);assert.equal(row.lastObservedAt,2000);}
 assert.ok(r.vision[0].updates>r.vision[1].updates&&r.vision[1].updates>r.vision[2].updates);
 const blocked=r.obstructions.filter(x=>x.blockedSeconds===3.5);
 assert.equal(blocked[0].status,'FAILED');assert.equal(blocked[1].status,'ARRIVED');
 assert.equal(r.obstructions.find(x=>x.stuckSeconds===2&&x.blockedSeconds===6.5).elapsedSeconds,6);
 assert.equal(r.scheduler.find(x=>x.workload==='quiet').starts,1);
 for(const row of r.scheduler)if(row.minSpacingMs!==null)assert.ok(row.minSpacingMs>=row.config.minRequestIntervalMs);
 const motion=r.scheduler.filter(x=>x.workload==='motion'&&x.config.minRequestIntervalMs===2000);
 assert.ok(motion[0].starts>motion[1].starts&&motion[1].starts>motion[2].starts);
 const damage=r.scheduler.filter(x=>x.workload==='damage');
 assert.ok(damage[0].starts>damage[1].starts&&damage[1].starts>damage[2].starts);
 const slow=r.scheduler.filter(x=>x.workload==='mixed'&&x.latencyMs===12000);
 assert.ok(slow.find(x=>x.config.apiTimeoutMs===10000).timeouts>0);
 assert.equal(slow.find(x=>x.config.apiTimeoutMs===15000).timeouts,0);
 assert.equal(slow.find(x=>x.config.apiTimeoutMs===30000).timeouts,0);
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCurrentState}=require('../commander/current-state.js');
const {createEventPriority}=require('../commander/event-priority.js');
function fixture(options) {
 const scope={sessionId:'s',floorEpoch:'f'};
 const memory=createCurrentState({...scope,floorMap:{floorId:'1',rooms:[{id:'0',neighbors:['1']},{id:'1',neighbors:['0']}],exits:[]},enemies:['a','b'].map(enemyId=>({enemyId,position:{roomId:'0',x:150,y:150},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}))});
 const priority=createEventPriority(memory.snapshot(),options);let seq=0;
 const emit=(payload,enemyId='a',at=++seq)=>{const before=memory.snapshot(),r={...scope,eventId:String(++seq),enemyId,timestamp:at,payload};assert.equal(memory.applyReport(r,Math.max(at,before.snapshotAt)),'ACCEPTED');priority.observe(r,before,memory.snapshot());};
 const sight=(x,at,enemy='a',type='PLAYER_POSITION_UPDATED',roomId='0')=>emit({type,observation:{position:{roomId,x,y:150},observedAt:at}},enemy,at);
 const ack=()=>priority.acknowledge(priority.snapshot().revision);
 return {memory,priority,emit,sight,ack};
}
test('initial opportunity, multiple observers, global loss and death have dynamic urgency',()=>{
 const {priority:p,emit,sight,ack}=fixture(); assert.equal(p.snapshot().priority,'HIGH');ack();
 sight(100,1,'a','PLAYER_SPOTTED');assert.equal(p.snapshot().priority,'HIGH');ack();
 sight(100,2,'b','PLAYER_SPOTTED');ack();
 const lost={type:'PLAYER_LOST',lastKnown:{position:{roomId:'0',x:100,y:150},observedAt:1}};
 emit(lost,'a',3);assert.equal(p.snapshot().meaningful,false);ack();
 emit({type:'ENEMY_DIED'},'b',4);assert.ok(p.snapshot().entries.some(e=>e.reason==='GLOBAL_SIGHT_LOST'));assert.equal(p.snapshot().priority,'HIGH');
});
test('cumulative movement, room changes and small damage cross configurable thresholds',()=>{
 const {priority:p,sight,emit,ack}=fixture({movementThreshold:60,hpThreshold:10});ack();sight(100,1,'a','PLAYER_SPOTTED');ack();
 sight(125,2);sight(150,3);assert.equal(p.snapshot().meaningful,false);
 sight(160,4);assert.ok(p.snapshot().entries.some(e=>e.reason==='SIGNIFICANT_MOVEMENT'));ack();
 sight(160,5,'a','PLAYER_POSITION_UPDATED','1');assert.equal(p.snapshot().priority,'HIGH');ack();
 for(const [a,b,t] of [[50,47,6],[47,44,7]]) emit({type:'ENEMY_DAMAGED',previousHp:a,currentHp:b},'a',t);
 assert.equal(p.snapshot().meaningful,false);
 emit({type:'ENEMY_DAMAGED',previousHp:44,currentHp:40},'a',8);assert.equal(p.snapshot().priority,'HIGH');
});
test('event floods coalesce without losing current state/history or newer watermark work',()=>{
 const {priority:p,sight,memory,ack}=fixture();sight(100,1,'a','PLAYER_SPOTTED');ack();
 for(let i=2;i<302;i++) sight(100+i%10,i);
 const s=p.snapshot();assert.equal(s.entries.length,1);assert.equal(s.entries[0].count,300);
 assert.equal(memory.getHistory().length,301);assert.equal(memory.snapshot().player.lastKnown.observedAt,301);
 sight(101,302);p.acknowledge(s.revision);assert.equal(p.snapshot().entries.length,1);
 const copy=p.snapshot();copy.entries.length=0;assert.equal(p.snapshot().entries.length,1);
 ack();assert.equal(p.snapshot().entries.length,0);
});
test('sound and useful recovery are medium; routine tasks remain low and old observations cannot regress anchor',()=>{
 const {priority:p,sight,emit,ack}=fixture();ack();
 emit({type:'TASK_COMPLETED',taskId:'t',orderType:'MOVE'},'a',1);assert.equal(p.snapshot().meaningful,false);ack();
 emit({type:'SOUND_DETECTED',clue:{clueId:'c',soundType:'DASH',detectedAt:2,estimatedPosition:{roomId:'0',x:100,y:100}}},'a',2);assert.equal(p.snapshot().priority,'MEDIUM');ack();
 emit({type:'SOUND_INVESTIGATION_COMPLETED',clueId:'c',result:'COMPLETED'},'a',3);assert.equal(p.snapshot().priority,'MEDIUM');ack();
 sight(100,10,'a','PLAYER_SPOTTED');ack();sight(270,5);assert.equal(p.snapshot().meaningful,false);ack();
 sight(110,11);assert.equal(p.snapshot().meaningful,false);
});
test('scope, disposal, configuration and watermark boundaries are explicit',()=>{
 const f=fixture();assert.equal(f.priority.observe({sessionId:'other'}, {},{}),false);
 assert.throws(()=>f.priority.acknowledge(999),TypeError);
 for(const n of [0,-1,NaN,Infinity]) assert.throws(()=>fixture({hpThreshold:n}),TypeError);
 f.priority.dispose();assert.equal(f.priority.snapshot().entries.length,0);
 assert.equal(f.priority.observe({sessionId:'s',floorEpoch:'f'}, {},{}),false);
});

test('death remains high after a sub-threshold lethal damage report already marked the agent dead',()=>{
 const {priority:p,emit,ack}=fixture();ack();
 emit({type:'ENEMY_DAMAGED',previousHp:50,currentHp:5},'a',1);ack();
 emit({type:'ENEMY_DAMAGED',previousHp:5,currentHp:0},'a',2);
 assert.equal(p.snapshot().meaningful,false);ack();
 emit({type:'ENEMY_DIED'},'a',3);
 assert.equal(p.snapshot().entries.find(e=>e.reason==='ENEMY_DIED').priority,'HIGH');
});

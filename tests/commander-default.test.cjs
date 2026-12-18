'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {boot}=require('./helpers/game-harness.cjs');
test('shipped startup defaults to offline automatic Mock, has no off button, and starts local sensors without a backend',async()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');assert.equal(html.includes('id="commander-off"'),false);
 let calls=0;const run=boot(20261218,{fetchImpl:()=>{calls++;throw Error('network forbidden');}});
 assert.equal(run('window.BlindSpotCommander.inspect().mode'),'mock');assert.equal(run('window.BlindSpotCommander.inspect().transport'),'local');
 assert.equal(run('commanderAutomatic'),true);assert.equal(run("$('commander-http').disabled"),true);run("$('commander-http').click()");assert.equal(run('window.BlindSpotCommander.inspect().transport'),'local');assert.equal(run("$('commander-local')['aria-pressed']"),'true');
 run('startGame();const initial=window.BlindSpotCommander.inspect();');
 assert.equal(run('floorNow().enemies.filter(e=>e.hp>0).every(e=>!!e.taskExecution&&!!e.visualSensor&&!!e.hearingSensor)'),true);
 const result=await run('window.BlindSpotCommander.decide()');assert.equal(result.ok,true);assert.equal(calls,0);
 run("menu();startGame();const restarted=window.BlindSpotCommander.inspect();");assert.equal(run('initial.sessionId!==restarted.sessionId'),true);
 assert.equal(run('restarted.mode'), 'mock');assert.equal(run('restarted.transport'),'local');run('menu()');
});
test('default enabled reactions pursue only the legitimate lost position without a model or mode click',()=>{
 const run=boot();run('startGame();const f=floorNow(),e=f.enemies[0];');
 assert.equal(run(`(()=>{
  Object.assign(game.player,{x:-1000,y:-1000});f.furniture=[];
  const p={roomId:String(roomAt(e.x,e.y)),x:150,y:150};
  const c=center(Number(p.roomId));Object.assign(e,{x:c.x-70,y:c.y,angle:0});
  const ex=e.taskExecution;ex.observeVisual({position:p,observedAt:0});ex.observeVisual(null);
  const before=e.x;for(let n=0;n<8;n++)ex.tick(.04);
  return e.x>before&&ex.getBehavior()==='PURSUE'&&ex.getReaction().reaction.lastKnown.position.x===150;
 })()`),true);run('menu()');
});

test('default Mock pursuit opens a closed door only at its approach and crosses to the observed room',()=>{
 const run=boot();assert.equal(run(`(()=>{
  startGame();const f=floorNow(),d=f.doors[0],e=f.enemies[0];f.furniture=[];d.open=false;
  for(const other of f.enemies)if(other!==e)other.hp=0;
  Object.assign(game.player,{x:-1000,y:-1000});Object.assign(e,doorApproach(d,d.roomA));e.roomId=d.roomA;
  const target=doorApproach(d,d.roomB),c=center(d.roomB),ex=e.taskExecution;
  ex.observeVisual({position:{roomId:String(d.roomB),x:target.x-c.x+150,y:target.y-c.y+150},observedAt:0});ex.observeVisual(null);
  for(let n=0;n<500&&ex.getReaction().reaction.phase==='PURSUE';n++){
   const wasOpen=d.open,before={x:e.x,y:e.y};ex.tick(.04);
   if(!wasOpen&&d.open&&distance(before,d)>32.01)return false;
  }
  return d.open&&roomAt(e.x,e.y)===d.roomB&&ex.getReaction().reaction.phase==='LOCAL_SEARCH';
 })()`),true);run('menu()');
});

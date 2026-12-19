'use strict';
const fs=require('node:fs'),path=require('node:path');
const scripts=['behavior.js', 'context-builder.js', 'current-state.js', 'decision-requests.js', 'decision-scheduler.js', 'event-priority.js', 'failure-policy.js', 'local-navigation.js', 'mock-provider.js', 'order-dispatcher.js', 'order-validator.js', 'report-bus.js', 'room-graph.js', 'session-log.js', 'settlement-view.js', 'task-controller.js', 'http-provider.js'];
const routes=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],
 ...scripts.map(file=>['/commander/'+file,['commander/'+file,'application/javascript; charset=utf-8']]),
 ...['gun-shot.mp3','reload.mp3','knife.mp3','grenade.mp3','hit.mp3','bandage.mp3','ambience.mp3','heart_beat.mp3','bgm.mp3','switch.mp3'].map(file=>['/assets/audio/'+file,['assets/audio/'+file,'audio/mpeg']]),
 ['/assets/icon.png',['assets/icon.png','image/png']],
 ['/assets/js/stairs-cutscene.js',['assets/js/stairs-cutscene.js','application/javascript; charset=utf-8']],
 ['/assets/js/exit-cutscene.js',['assets/js/exit-cutscene.js','application/javascript; charset=utf-8']],
 ['/assets/js/intro-cutscene.js',['assets/js/intro-cutscene.js','application/javascript; charset=utf-8']]]);
function getPublicAsset(url){
 const route=routes.get(url.split('?')[0]);if(!route)return null;
 try{return {body:fs.readFileSync(path.join(__dirname,'..',route[0])),type:route[1]};}catch{return null;}
}
module.exports={getPublicAsset,publicPaths:Object.freeze([...routes.keys()])};

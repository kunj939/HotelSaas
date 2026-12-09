const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('public/assets/table-bills.js','utf8');
const settle=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const timers=new Map(),clips=[],spoken=[],notices=[],print=[],requests=[];let counter=0,orders=[];
 class Audio{constructor(){this.currentTime=0}play(){clips.push(this.src);return this.fail?Promise.reject(Object.assign(new Error(),{name:this.fail})):Promise.resolve()}pause(){this.paused=true}}
 const speech={getVoices:()=>[],speak:u=>{spoken.push(u.text);u.onend()},cancel:()=>{}};
 const S={actor:{id:1,role:'owner',active_restaurant_id:1},voice:false};
 const env={S,Audio,URL,SpeechSynthesisUtterance:class{constructor(text){this.text=text}},speechSynthesis:speech,window:{speechSynthesis:speech},localStorage:{getItem:()=>null,setItem:()=>{}},document:{baseURI:'https://tablebloom.test/',visibilityState:'visible',querySelector:()=>null},toast:t=>notices.push(t),console,setTimeout:(f)=>{timers.set(++counter,f);return counter},clearTimeout:id=>timers.delete(id),setInterval:()=>++counter,clearInterval:()=>{},api:async()=>{requests.push(1);return {orders}}};
 vm.createContext(env);vm.runInContext(source+'\naskPrintBill=o=>printed.push(o.id);this.playback=voicePlayback;',Object.assign(env,{printed:print}));
 return {env,S,clips,spoken,notices,print,timers,requests,setOrders:x=>orders=x};
}
(async()=>{
 const f=fixture(),{env,S,clips}=f;
 env.toggleVoice();await settle();assert(S.voiceReady);assert.match(clips[0],/voice-enabled.wav$/);
 env.speakOrder({id:2});env.speakOrder({id:3});assert.equal(clips.length,1);
 env.playback.audio.onended();await settle();assert.match(clips[1],/new-order.wav$/);
 env.playback.audio.onended();await settle();assert.equal(clips.length,3);
 env.toggleVoice();await settle();assert(!S.voice);assert(!S.voiceReady);assert.equal(env.playback.queue.length,0);assert.equal(f.timers.size,0);
 env.playback.audio.fail='NotAllowedError';env.toggleVoice();await settle();assert(!S.voiceReady);assert.match(f.notices.at(-1),/Enable voice/);
 env.playback.audio.fail='NotSupportedError';env.toggleVoice();await settle();assert(S.voiceReady);assert.equal(f.spoken.length,1);
 env.stopVoiceAlerts();S.voice=false;
 f.setOrders([{id:10,status:'new'}]);env.startOrderWatch();await settle();assert.equal(f.print.length,0);
 const watch=S.watch;env.startOrderWatch();assert.equal(S.watch,watch,'Navigation preserves baseline');
 f.setOrders([{id:10,status:'new'},{id:11,status:'new'}]);await env.checkNewOrders();await env.checkNewOrders();assert.deepEqual(f.print,[11]);
 S.actor.active_restaurant_id=2;env.startOrderWatch();await settle();assert.notEqual(S.watch,watch);assert.deepEqual(f.print,[11],'Switching outlet does not announce old orders');
 let finish;env.api=()=>new Promise(r=>finish=r);const pending=env.checkNewOrders();await env.checkNewOrders();S.actor=null;finish({orders:[{id:12,status:'new'}]});await pending;assert.deepEqual(f.print,[11],'No late alert after logout');
 assert.equal(S.watch.busy,false);
 console.log('PASS: voice clip queue, stop, blocked playback, speech fallback, stable watch, dedupe, outlet switch and logout.');
})().catch(e=>{console.error(e);process.exit(1)});

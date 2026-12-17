import assert from 'node:assert/strict';
import { Rhythm, PlaybackWatch } from '../web/rhythm.js';
import { Meter } from '../web/audio.js';
for (const bpm of [72,90,105,120,148,174]){
  const r=new Rhythm(), frame={};
  const m=new Meter({sampleRate:44100},null,true,true);
  m.last=0;
  let next=100;
  for(let now=0;now<12000;now+=20){
    const hit=now>=next;
    if(hit)next+=60000/bpm;
    r.read(now,20,hit?.52:.004,.64,frame);
    m.read(now,{rms:hit?.2:.04,bins:btoa(String.fromCharCode(hit?207:80).repeat(64)),line:btoa(String.fromCharCode(128).repeat(64))});
  }
  console.log(bpm,frame.tempo.toFixed(1),m.frame.tempo.toFixed(1));
  assert(Math.abs(frame.tempo-bpm)<4);
  assert(Math.abs(m.frame.tempo-bpm)<4);
  r.read(16000,20,0,0,frame);
  assert.equal(frame.tempo,0);
}
const w=new PlaybackWatch();
for(const state of [-1,3,5]){
  w.arm(100);assert(!w.tick(9800,state,0));assert(w.tick(10200,state,0));
}
w.arm(100);w.tick(200,1,0);w.tick(8000,1,7);
assert(!w.tick(16000,3,7));assert(w.tick(20500,3,7));
w.stop();assert(!w.tick(40000,5,0));
w.arm(100);w.tick(200,1,1);assert(!w.tick(30000,2,1));
assert(!w.tick(50000,2,1));
console.log('Playback timeout and pause tests passed.');

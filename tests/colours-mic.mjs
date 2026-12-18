import assert from 'node:assert/strict';
import {ColourMemory} from '../web/colours.js';
import {watchMic} from '../web/microphone.js';
import {Artwork} from '../web/art.js';
import {emptyAudio,previewAudio} from '../web/audio.js';
const store={getItem(){return this.value},setItem(k,v){this.value=v}};
const p=previewAudio(emptyAudio(),1);
let seed=107;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const refs=new ColourMemory(store,random);
const hues=new Set();
function verify(colors){
  assert.ok(colors.length>=3&&colors.length<=6);
  assert.ok(colors.every(c=>/^#[a-f0-9]{6}$/.test(c)));
  assert.ok(Math.abs(colors.weights.reduce((a,b)=>a+b)-1)<1e-6);
}
for(let i=0;i<500;i++){const colors=refs.next(p);verify(colors);hues.add(colors[0])}
assert.ok(hues.size>490);
assert.equal(store.value,undefined);
console.log('Generated distinct main colours for a constant input:',hues.size,'/ 500');
const palette=['#2c3645','#beeae0','#f2aa72','#e6576e'];
palette.weights=[.49,.35,.11,.05];
palette.title='private name';
refs.learn(palette);refs.learn(palette);
assert.ok(!store.value.includes(palette.title));
const learned=new ColourMemory(store,()=>.54);
assert.equal(learned.saved.length,1);
const cut=learned.next(p);
verify(cut);assert.equal(cut.length,4);
assert.equal(learned.next(p).length,6);
assert.equal(learned.next(p).length,4);
assert.ok(cut.weights[0]>cut.weights[1]&&cut.weights[3]>.05);
for(let i=0;i<45;i++)refs.learn(['#'+(0xcab000+i).toString(16)]);
assert.equal(refs.saved.length,32);
for(let i=0;i<12;i++)verify(refs.next(p));
console.log('Palette diversity, weighting, deduplication and bounded colour-only storage passed');

const wait=ms=>new Promise(r=>setTimeout(r,ms));
const env=Object.assign(new EventTarget(),{document:new EventTarget(),navigator:{
  mediaDevices:new EventTarget(),permissions:{query:async()=>({state:'granted'})}
}});
const track=()=>Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended'}});
function stream(t=track()){return {getAudioTracks:()=>[t],getTracks:()=>[t]}}
const current={context:Object.assign(new EventTarget(),{state:'interrupted',async resume(){this.state='running'}}),stream:stream()};
let requests=0,stopped=0;
const ops={current:()=>true,notice:()=>{},capture:async()=>{requests++;return stream()},
 replace:fresh=>current.stream=fresh,stop:()=>stopped++};
const close=watchMic(current,ops,env);
assert.equal(current.context.state,'running');
function end(){const t=current.stream.getTracks()[0];t.stop();t.dispatchEvent(new Event('ended'))}
env.document.hidden=true;end();await wait(550);assert.equal(requests,0);
env.document.hidden=false;env.document.dispatchEvent(new Event('visibilitychange'));
await wait(1100);assert.equal(requests,1);
end();close();await wait(560);assert.equal(requests,1);
current.stream=stream();env.navigator.permissions.query=async()=>({state:'denied'});
const stop=watchMic(current,ops,env);
end();await wait(550);stop();assert.equal(stopped,1);assert.equal(requests,1);
console.log('Microphone resume, reconnect, explicit stop and permission denial passed');

globalThis.window={devicePixelRatio:1};
const ctx={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
const art=new Artwork({clientWidth:340,clientHeight:220,getContext:()=>ctx});
art.setPalette(cut,true);
let t=0;
for(let i=0;i<28;i++)art.draw(t+=.08,p);
const from=art.paths.slice();
art.regenerate(22);art.draw(t+=.016,p);
let jump=0;for(let i=0;i<from.length;i++)jump=Math.max(jump,Math.abs(art.paths[i]-from[i]));
assert.ok(jump<.001);
for(let i=0;i<31;i++)art.draw(t+=.08,p);
assert.equal(art.transition,1);
assert.notDeepEqual(art.paths,from);
const rest=emptyAudio();
for(const mute of [false,true]){
  for(let i=0;i<22;i++)art.draw(t+=.08,p);
  for(let i=0;i<50;i++)art.draw(t+=.08,rest,mute);
  const {width,height,data}=art.frame;
  let min=height,max=0,contrast=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++){
    const delta=255-data[(y*width+x)*4+c];
    if(delta){min=Math.min(min,y);max=Math.max(max,y);contrast=Math.max(contrast,delta)}
  }
  const floor=height-art.barHeight;
  assert.ok(min>=floor-7&&min<floor&&max>=floor-1&&max<=floor+1&&contrast<=26);
  console.log(mute?'mute':'silence',{min,max,floor,contrast});
}

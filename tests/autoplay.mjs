import assert from 'node:assert/strict';
import {openPlayer} from '../web/players.js';
import {Queue,links} from '../web/queue.js';

// Model an embedded player that permits audio only in the first, user-started
// iframe. Network-free, with delayed EOF and repeated embedding errors.
let instance, created=0, now=0;
const started=[],loads=[],errors=[];
globalThis.location={origin:'http://127.0.0.1'};
globalThis.document={hidden:false,createElement:()=>({}),head:{append(){window.onYouTubeIframeAPIReady()}}};
globalThis.window={YT:{Player:class {
  constructor(element,{events,videoId}){
    created++;
    instance=this;
    this.events=events;
    this.id=videoId;
    this.state=5;
    queueMicrotask(()=>events.onReady({target:this}));
  }
  getVideoData(){return {video_id:this.id,title:this.id}}
  getPlayerState(){return this.state}
  getCurrentTime(){return now}
  change(state){this.state=state;this.events.onStateChange({target:this,data:state})}
  playVideo(){started.push(this.id[0]);this.change(1)}
  pauseVideo(){this.change(2)}
  loadVideoById(id){
    loads.push(id[0]);
    this.change(0);
    this.id=id;
    this.change(3);
    if(id.startsWith('b')||id.startsWith('c')){
      const data=id.startsWith('b')?101:150;
      this.events.onError({target:this,data});
      this.events.onError({target:this,data});
    }else if(id.startsWith('f'))this.events.onAutoplayBlocked({target:this});
    else this.playVideo();
  }
}}};
const q=new Queue(),box={replaceChildren(){}},done=()=>new Promise(r=>setImmediate(r));
const {entries}=await links([...'aabcdf'].map(c=>'https://youtu.be/'+c.repeat(11)).join('\n'),box,new AbortController().signal);
q.reset(entries);
let blocked=false;
function advance(){
  const next=q.next();
  if(!next)return;
  q.active=next;
  assert.ok(player.loadVideo({...next.source,autoplay:true},report,sync));
}
function sync(data){
  if(data.ended)advance();
  if(data.blocked)blocked=true;
}
function report(info){
  if(!info.error)return;
  errors.push(info.code);
  q.active.failed=true;
  queueMicrotask(advance);
}
const player=openPlayer(q.active.source,box,report,sync);
try{
  await done();
  assert.deepEqual(started,[]);
  player.command('play');
  player.command('pause');
  assert.equal(q.index,0);
  player.command('play');
  instance.change(0);
  assert.equal(q.index,1);
  now=100;
  instance.events.onStateChange({target:instance,data:0});
  await done();
  assert.deepEqual(errors,[101,150]);
  assert.deepEqual(loads,['a','b','c','d']);
  assert.deepEqual(started,['a','a','a','d']);
  assert.equal(q.index,4);
  instance.change(0);
  assert.equal(blocked,true);
  assert.equal(q.index,5);
  assert.ok(!q.active.failed);
  player.command('play');
  assert.equal(started.at(-1),'f');
  instance.change(0);
  assert.equal(created,1);
  console.log('YouTube queue continuation, duplicate IDs, restricted tracks, pause and autoplay policy passed.');
}finally{player.dispose()}

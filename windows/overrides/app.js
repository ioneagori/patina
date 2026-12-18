import {ColourMemory} from './colours.js?v=293';
import {watchMic} from './microphone.js?v=293';
const colourMemory=new ColourMemory();
import {screenKeeper} from './display.js?v=292';
import {CoverGlow,backgroundInk} from './glow.js?v=20';
import {SongDirector} from './director.js?v=22';
import { PatternDeck, Sections, mood } from './motion.js?v=22';
import { openPlayer } from './players.js?v=291';
import {Queue,links} from './queue.js?v=29';
import {createSheet} from './sheet.js?v=29';
const playlist=new Queue();
let panel;
import { Artwork, families } from './art.js?v=293';
import { capture, Meter, emptyAudio, previewAudio } from './audio.js?v=29';
import { searchCovers, getPalette, automaticCover } from './cover.js?v=21';

const $ = id => document.getElementById(id);
const mark=document.querySelector('.mark');
for(let i=0;i<25;i++){
  const dot=document.createElement('i'),x=i%5-2,y=Math.floor(i/5)-2;
  dot.style.setProperty('--delay',(Math.hypot(x,y)*.36-3.9)+'s');
  dot.style.setProperty('--x',(-.58*x)+'px');
  dot.style.setProperty('--y',(-.58*y)+'px');
  mark.append(dot);
}
const art = new Artwork($('art'));
const previewColors = ['#ECDECA','#C6976B','#B5B3B0','#EEEAE6','#41403E'];
const demo = emptyAudio();
const rest = emptyAudio();
const deck = new PatternDeck(families,'reed-0','patina-pattern-round-v1');
let linked = null;
let mode = 'preview';
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
let listening = null;
let requestId=0;
let selected;
let current = {};

let coverSearch;
let notice;
let pausedTime = 0;
let lastTime = performance.now();
let forceFrame = true;
const blendButtons=Array.from($('blends').children);
const strengths={focus:0,overlay:55,screen:65};
let blendMode='overlay';
try{
  const pref=JSON.parse(localStorage.getItem('patina-blend-v1'));
  if(blendButtons.some(b=>b.dataset.blend===pref?.mode))blendMode=pref.mode;
  for(const key of ['overlay','screen']){
    const n=pref?.levels?.[key];
    if(Number.isInteger(n)&&n>=0&&n<=100)strengths[key]=n;
  }
}catch{}
function updateBlend(save){
  const percent=strengths[blendMode];
  art.overlay=percent/100;
  art.screen=blendMode==='screen';
  for(const button of blendButtons)button.setAttribute('aria-pressed',String(button.dataset.blend===blendMode));
  const bar=$('strength');
  bar.value=percent;
  bar.disabled=blendMode==='focus';
  bar.style.setProperty('--fill',percent+'%');
  bar.setAttribute('aria-valuetext',percent+'%');
  $('strengthValue').textContent=percent+'%';
  if(save)try{localStorage.setItem('patina-blend-v1',JSON.stringify({mode:blendMode,levels:strengths}));}catch{}
  art.asleep=false;forceFrame=true;
}
for(const button of blendButtons)button.onclick=()=>{blendMode=button.dataset.blend;updateBlend(true)};
$('strength').oninput=e=>{strengths[blendMode]=Number(e.target.value);updateBlend(true)};
updateBlend(false);


function notify(message) {
  clearTimeout(notice);
  $('toast').textContent = message;
  $('toast').hidden = false;
  notice = setTimeout(() => $('toast').hidden = true, 4900);
}

const glow=new CoverGlow($('glow'));
let currentColors;
const root=document.documentElement;
function appearance(){
  const dark=$('dark').checked, ambient=$('ambient').checked;
  root.classList.toggle('dark',dark);
  root.classList.toggle('ambient',ambient);
  art.dark=dark;
  if(currentColors){
    art.setPalette(currentColors,true);
    art.asleep=false;
    forceFrame=true;
  }
  try{localStorage.setItem('patina-look',JSON.stringify({dark,ambient}));}catch{}
}
try{
  const look=JSON.parse(localStorage.getItem('patina-look'));
  $('ambient').checked=!!look?.ambient;
  $('dark').checked=!!look?.dark;
}catch{}
$('dark').onchange=$('ambient').onchange=appearance;
appearance();
$('results').oncontextmenu=$('results').ondragstart=event=>event.preventDefault();
function setColors(colors) {
  currentColors=colors;
  root.style.setProperty('--dominant',backgroundInk(colors));
  const palette=$('palette');
  while(palette.children.length>colors.length)palette.lastElementChild.remove();
  palette.classList.toggle('many',colors.length>5);
  const labels=[];
  colors.forEach((color,i) => {
    const swatch = $('palette').children[i] || $('palette').appendChild(document.createElement('span'));
    swatch.style.backgroundColor = color;
    const w=colors.weights?.[i];
    const share=w==null?'':w<.0001?' · <0.01%':' · '+(w*100).toFixed(w<.01?2:1)+'%';
    swatch.title=color+share;
    labels.push(swatch.title);
  });
  palette.title=colors.weights?labels.join('\n'):'Choose album cover';
  art.setPalette(colors);
  panel?.now(current,colors);
  forceFrame = true;
}

const director=new SongDirector(deck,art);
function regenerate(profile) {
  if(profile)director.choose({...profile});
  else director.begin(!!listening||!!output||!!(host&&linked&&syncBox.checked));
  forceFrame=true;
}
function track(info, state) {
  current = info;
  $('cover').hidden = !info.cover;
  $('cover').crossOrigin = 'anonymous';
  if (info.cover) $('cover').src = info.cover;
  else $('cover').removeAttribute('src');
  $('title').textContent = [info.title,info.artist].filter(Boolean).join(' · ') || 'No Track';
  $('status').textContent = state;
  panel?.now(current,currentColors);
}

$('cover').onerror = () => $('cover').hidden = true;
setColors(previewColors);
art.regenerate(deck.opening());
const canShare=!!navigator.mediaDevices?.getDisplayMedia;
let lastTrace=-Infinity;
// The native bridge only accepts transport states, and returns reduced
// frequency bins and a short graphical trace. It never passes PCM into JS.
const win=location.hostname==='patina.local'?window.chrome?.webview:null;
const mac=location.hostname==='127.0.0.1'?window.webkit?.messageHandlers?.patina:null;
const host=win||mac;
const keepDisplay=screenKeeper(window.patinaDisplayControl ? host : null);
function syncDisplay(){
  const file=listening?.player;
  const playing=linked?.playing || (file && !file.paused && !file.ended && !file.error);
  const listeningLive=listening && !file;
  const preview=!linked && !listening && mode==='preview' && !paused;
  keepDisplay(playing || listeningLive || preview);
}
let output=null,outputMode='',lastPacket=0,outputError=false,asked=false;
function receive({data}){
  if(!output)return;
  if(data.error){
    outputError=true;
    if(listening?.system){
      stopAudio();
      notify('Computer audio unavailable. Check audio capture permissions and try again.');
    }else notify('Player output unavailable. Check audio permissions or choose another input.');
    return;
  }
  lastPacket=performance.now();
  outputError=false;
  output.read(lastPacket,data);
}
win?.addEventListener('message',receive);
if(mac)window.patinaMeter=data=>receive({data});
const syncBox=$('syncAudio');
syncBox.parentElement.hidden=!host&&!canShare;
syncBox.checked=!!host||canShare;
$('syncHint').textContent=win?'Analyze only the Patina player on this device.':
  mac?'Allow macOS audio capture to follow this player. No screen frames are read.':
  canShare?'When you press Play, select this Patina tab and enable tab audio. Cancel to use motion preview.':
  'This browser cannot share tab audio. Use a microphone or a local file for live motion.';
function signalUI(){
  if(host){
    const mode=listening?.system?'computer':linked?.playing&&!linked.compact&&!listening&&syncBox.checked?'play':'';
    if(mode!==outputMode){
      outputMode=mode;
      output=mode==='computer'?listening.meter:mode?new Meter({sampleRate:mac?48000:44100},null,true,true):null;
      lastPacket=performance.now();
      outputError=false;
      host.postMessage(mode||'stop');
    }
  }
  const active=!!listening;
  $('signal').hidden=$('monitor').hidden=!active&&!linked;
  $('monitor').title=output?'Local output · estimated BPM':active?'Measured audio input':'Playback preview · choose Computer Audio to sync';
}
function liveLabel(frame){
  if(frame.level<.024)return 'No signal';
  return frame.tempo?'Live · '+Math.round(frame.tempo)+' BPM':'Live audio';
}
function systemInput(){
  if(!host)return;
  if(!linked){playlist.reset();panel.render()}
  stopAudio();
  const meter=new Meter({sampleRate:mac?48000:44100},null,true,true);
  const sections=new Sections();
  const session=listening={system:true,meter,frame:meter.frame,sections,profile:sections.profile,source:'Computer Audio'};
  mode=linked?'link':'live';
  director.reset();
  director.begin(true);
  session.timer=setInterval(()=>monitor(session),150);
  $('stop').hidden=$('level').hidden=false;
  $('computer').setAttribute('aria-pressed','true');
  if(!linked)track({title:session.source},'Listening');
  renderTransport();
  pauseMotion(false);
}

function showSignal(values,label,now){
  if(now-lastTrace<20 && label===$('signalState').textContent)return;
  lastTrace=now;
  if($('signalState').textContent!==label)$('signalState').textContent=label;
  let d='';
  // Rounded joins follow the same signed trace as the particle surface.
  const y=i=>12-11*values[i];
  d='M1 '+y(0).toFixed(2);
  for(let i=1;i<63;i++){
    d+='Q'+(1+i*1.33).toFixed(2)+' '+y(i).toFixed(2)+' '+(1+(i+.5)*1.33).toFixed(2)+' '+((y(i)+y(i+1))*.5).toFixed(2);
  }
  d+='L84.79 '+y(63).toFixed(2);
  $('trace').setAttribute('d',d);
}
// This guide is tied only to the linked player's clock, never labelled as audio.
const free=emptyAudio();
free.guide=new Float32Array(64);
function playbackMotion(s,time){
  const dt=Math.max(0,Math.min(.08,time-(s.lastTime??time)));
  s.lastTime=time;
  const position=Number.isFinite(s.position)?s.position:0;
  if(!Number.isFinite(s.clock) || Math.abs(position-s.clock)>1.6)s.clock=position;
  if(s.playing)s.clock+=dt;
  const p=s.compact?time:s.clock;
  previewAudio(free,p);
  const offset=art.design.phase;
  const sweep=p*.94+offset;
  for(let i=0;i<64;i++){
    const x=i/63;
    free.guide[i]=.19*Math.sin(11*x-sweep+.7*Math.cos(5*x+.42*p))+
      .085*Math.sin(19*x+.69*sweep+offset)+.04*Math.cos(33*x-1.27*p);
  }
  return free;
}
function draw(now) {
  const muted=volume===0 && (!listening || !!listening.player || (!!linked&&!listening.system));
  const falling=muted ? art.fall<1 : art.fall>0;
  if (paused && !falling) pausedTime += now - lastTime;
  lastTime = now;
  const time = (now - pausedTime) / 1000;
  if (listening) {
    if(!listening.system)listening.frame=listening.meter.read(now);
    const f=listening.frame;
    if(!muted&&!listening.system)showSignal(f.trace,listening.player?.paused?'Paused':liveLabel(f),now);
  }
  if (forceFrame || !paused || falling) {
    const motion=linked && (linked.playing || linked.compact);
    const live=!!listening;
    if(output){
      if(now-lastPacket>210)output.read(now);
      if(!muted)showSignal(output.frame.trace,outputError?'Output unavailable':liveLabel(output.frame),now);
    }
    const audio=output&&!outputError?output.frame:live ? listening.frame : motion ? playbackMotion(linked,time) :
      mode==='preview' ? previewAudio(demo,time) : rest;
    if(!muted && linked && !listening && !output)showSignal(motion?free.guide:rest.trace,
      motion?'Motion preview':linked.error?'Unavailable':linked.ready?'Ready':'Loading…',now);
    if(muted && (listening||linked))showSignal(rest.trace,'Muted',now);
    if(!muted)director.sample(audio,time);
    if($('ambient').checked)glow.draw(now,muted?rest:audio);
    art.draw(time, muted?rest:audio,muted);
    const label="New pattern · "+styleNames[art.design.cut];
    if($('shuffle').title!==label)$('shuffle').title=label;
    forceFrame = false;
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
window.addEventListener('resize', () => forceFrame = true);
const footer=document.querySelector('footer');
new ResizeObserver(()=>{
  if(art.barHeight!==footer.offsetHeight){
    art.barHeight=footer.offsetHeight;
    art.asleep=false;
    art.quietFor=0;
  }
  document.body.style.setProperty('--player-height',footer.offsetHeight+'px');
  forceFrame=true;
}).observe(footer);

function pauseMotion(value) {
  paused = value;
  syncDisplay();
  const label = paused ? 'Resume motion' : 'Pause motion';
  $('pause').title = label;
  $('pause').setAttribute('aria-label',label);
  $('pause').setAttribute('aria-pressed',String(paused));
  $('pause').querySelector('path').setAttribute('d',
    'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4' + (paused?'M3 3l18 18':''));
}
pauseMotion(paused);
$('pause').onclick = () => pauseMotion(!paused);
$('shuffle').onclick = () => {
  if (paused) pauseMotion(false);
  if (mode === 'idle') {
    mode = 'preview';
    syncDisplay();
    if (current.artist === undefined) track({}, '');
    else $('status').textContent = 'Preview';
  }
  director.shuffle();
  forceFrame=true;
};

function endMatch(s) {
  s.matchVersion=(s.matchVersion||0)+1;
  s.matcher?.terminate();
  s.matcher=null;
  if(s.inputTap){
    s.inputTap.port.close();
    s.meter.input.disconnect(s.inputTap);
    s.inputTap=null;
  }
}
function stopAudio() {
  requestId++;
  queueVersion++;
  const session = listening;
  listening = null;
  if (session) {
    clearInterval(session.timer);
    session.unwatch?.();
    endMatch(session);
    if(session.player){
      session.player.pause();
      session.player.removeAttribute('src');
      session.player.load();
      session.player.hidden=true;
      URL.revokeObjectURL(session.url);
    }
    session.stream?.getTracks().forEach(t => t.stop());
    session.meter.input?.disconnect();
    session.context?.close().catch(() => {});
  }
  $('level').hidden = true;
  for (const source of ['mic','computer']) $(source).setAttribute('aria-pressed','false');
  if (!linked) {
    mode = 'idle';
    $('stop').hidden = true;
    track({},'');
  } else {
    mode = 'link';
    if(art.listeningIn)director.begin(false);
    updateStatus();
  }
  renderTransport();
}
function unlink(resume=true) {
  if(!linked)return;
  linked?.request?.abort();
  linked?.dispose?.();
  linked = null;
  $('compact').hidden=true;
  renderTransport();
  $('dock').hidden = true;
  $('link').setAttribute('aria-pressed','false');
  if (listening) {
    mode = 'live';
    listening.sections = new Sections();
    listening.profile = listening.sections.profile;
    track({title:listening.source},'Listening');
    if(resume && listening.useMatch)startMatch(listening);
  } else {
    mode = 'idle';
    $('stop').hidden = true;
    track({},'');
  }
  syncDisplay();
}
function release() { playlist.reset(); unlink(false); stopAudio(); panel?.render(); coverSearch?.abort(); setColors(previewColors); }
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && listening && !listening.player && !listening.microphone) stopAudio();
});
$('stop').onclick = release;
window.addEventListener('pagehide', release);

function updateStatus() {
  renderTransport();
  if (!linked) return;
  $('compact').hidden=linked.compact || linked.type!=='YouTube' || !linked.key || linked.error;
  const live=listening ? (listening.sections.quiet>1800 ? 'No signal' : listening.hasSignal?'Live audio':'Listening') : output&&!outputError?'Player output':'Playback motion';
  $('status').textContent = linked.compact ? (listening ? live : 'Cover only') : linked.error ? 'Player unavailable' :
    !linked.key && !linked.ready ? 'Loading player…' : !linked.playing ? 'Press play' :
    [live,linked.label].filter(Boolean).join(' · ');
}

function tint(key) {
  let n = 17;
  for (const letter of key) n = (n*31 + letter.charCodeAt(0)) >>> 0;
  return mood({bass:.55,mid:(n%37)/37,high:.3,level:.63,brightness:(n%97)/97,
    beat:.17,tempo:98},n%65536);
}

async function linkedCover(session, info) {
  session.request?.abort();
  session.request = new AbortController();
  const signal = session.request.signal;
  const fallback = async () => {
    if(!info.cover)throw Error();
    const original=info.cover;
    const large=original.replace('/hqdefault.jpg','/maxresdefault.jpg').replace('-large.jpg','-t500x500.jpg');
    for(const cover of new Set([large,original])){
      signal.throwIfAborted();
      try{
        const colors=await getPalette(cover,AbortSignal.any([signal,AbortSignal.timeout(cover===original?5500:2700)]));
        return {cover,colors};
      }catch{signal.throwIfAborted();}
    }
    throw Error();
  };
  function apply(result, label) {
    if (signal.aborted || session.manual || linked !== session || session.key !== info.key) return;
    if(result.cover && label!=='Generated')colourMemory.learn(result.colors);
    setColors(result.colors);
    session.artwork=result.cover;
    if(result.cover)session.entry.info.cover=result.cover;
    session.locked=label==='Cover match'||(label!=='Generated' && session.hasArtist && session.hasTitle);
    session.label = label;
    track({...info, cover:result.cover},'');
    updateStatus();
  }
  // Choose once per track. A late archive response must not repaint a song.
  const artwork=fallback().catch(()=>null);
  const lookup=new AbortController();
  const limit=setTimeout(()=>lookup.abort(),4800);
  const search=()=>automaticCover(info,AbortSignal.any([signal,lookup.signal])).catch(()=>null);
  let result=null;
  try{
    if(info.topic){const direct=await artwork;if(direct)return apply(direct,'Thumbnail');}
    if(info.artist && info.title && session.type==='YouTube')result=await search();
    if(result)return apply(result,'Cover match');
    const local=await artwork;
    if(signal.aborted)return;
    if(local)return apply(local,session.type==='SoundCloud'?'Cover':'Thumbnail');
    if(session.type!=='YouTube' && info.artist && info.title)result=await search();
    if(result)return apply(result,'Cover match');
    apply({cover:'', colors:tint(info.key)},'Generated');
  }finally{clearTimeout(limit);lookup.abort();}
}

function onItem(session, info) {
  if (session !== linked) return;
  if (info.error) {
    session.request?.abort();
    const restricted=session.type==='YouTube' && [101,150].includes(info.code);
    const resume=session.wantsPlay||session.playing||(restricted&&session.blocked&&session.source.autoplay);
    session.playing = false;
    session.error = true;
    track({title:session.type},'');
    session.key = null;
    updateStatus();
    if(navigator.onLine===false){
      session.wantsPlay=false;
      notify('Offline. Reconnect and press Play to retry.');
    }else failEntry(session.entry,!!resume,restricted);
    return;
  }
  const changed = session.key !== info.key;
  session.error = false;
  session.playing = info.playing;
  if(info.playing){session.blocked=false;session.wantsPlay=true;session.started=true}
  // Only a deliberate pause or autoplay refusal clears the play request.
  if (changed || (!session.manual && ((!session.hasTitle && info.title) || (!session.hasArtist && info.artist)))) {
    if (changed) {
      session.key = info.key;
      session.clock=undefined;
      session.locked=false;
      session.artwork='';

      session.manual = false;
      regenerate();
    }
    session.hasTitle = !!info.title;
    session.hasArtist = !!info.artist;
    if(!session.locked)session.label = 'Finding colors…';
    const details = {...info, title:info.title || session.entry.info.title || session.type};
    if(info.title)Object.assign(session.entry.info,{title:info.title,artist:info.artist,cover:info.cover});
    track({...details,cover:session.artwork},'');
    if(!session.locked)linkedCover(session,details);
  }
  updateStatus();
}
$('link').onclick = () => {
  $('unlink').hidden = !linked;
  $('linkError').textContent = '';
  $('links').showModal();
  $('address').focus();
  $('address').select();
};
$('unlink').onclick = () => { playlist.reset(); unlink(); panel.render(); $('links').close(); };
let pendingLinks;
$('links').addEventListener('close',()=>{
  pendingLinks?.abort();
  pendingLinks=null;
  $('loadLink').querySelector('.primary').disabled=false;
});
$('loadLink').onsubmit = async event => {
  event.preventDefault();
  if(pendingLinks)return;
  pendingLinks=new AbortController();
  const {signal}=pendingLinks;
  const form=$('loadLink');
  form.querySelector('.primary').disabled=true;
  $('linkError').textContent='Reading links…';
  try{
    const {entries,at,warning}=await links($('address').value,form.querySelector('.reader'),signal);
    if(signal.aborted||!$('links').open)return;
    $('linkError').textContent='';
    $('links').close();
    clearTimeout(notice);
    $('toast').hidden=true;
    startQueue(entries,at,false);
    if(warning)notify(warning);
  }catch(e){
    if(signal.aborted)return;
    $('linkError').textContent=e.message;
    pendingLinks=null;
    form.querySelector('.primary').disabled=false;
  }
};

function monitor(session) {
  if (listening !== session) return;
  const now = performance.now();
  if (document.hidden&&!session.system) session.frame = session.meter.read(now);
  const {frame, sections, profile} = session;
  $('level').value = frame.level;
  const change = sections.observe(frame, now);
  if (linked && !linked.error) {
    const quiet = sections.quiet>1800;
    if(quiet && linked.playing && !session.warned){
      session.warned=true;
      notify('No audio signal. Check volume and share the music tab with sound, or choose External Mic.');
    }
    if(frame.level>.055 && !session.hasSignal){
      session.hasSignal=true;
      updateStatus();
    }
    if (session.quiet!==quiet) {
      session.quiet=quiet;
      updateStatus();
    }
    return;
  }
  if(session.match && sections.quiet>3200)matchResult(session,null);
  if (change && !session.match && !session.manual) {
    setColors(session.microphone?colourMemory.next(profile):mood(profile,sections.index));
    regenerate(profile);
    track({title:session.source},'Live colors');
  }
  if (sections.quiet > 3200) {
    $('status').textContent = 'No audio detected';
    if (!session.warned && session.meter.computer) {
      notify(session.system?'Start playback in another app or check the audio output.':session.device ? 'Check the selected audio input and playback volume.' : 'Share the music tab with audio enabled, then start playback.');
      session.warned = true;
    }
  } else if (frame.level > .055 && $('status').textContent === 'No audio detected') {
    $('status').textContent = session.manual ? 'Live audio' : 'Listening';
  }
}

async function start(source) {
  const run=++requestId;
  const startButton = $('start');
  startButton.disabled = true;
  let stream, context;
  try {
    context = new AudioContext();
    const ready = context.resume().catch(() => {});
    const device=source==='computer' ? $('device').value : '';
    stream = await capture(source,!!linked && !linked.compact,device);
    await ready;
    if(run!==requestId){
      stream.getTracks().forEach(t=>t.stop());
      await context.close();return;
    }
    if (context.state !== 'running') throw Error('Audio is suspended. Check playback permissions and try again.');
    if (!stream.getAudioTracks().some(t => t.readyState === 'live')) {
      throw Error('Share a music tab with “Share tab audio” enabled.');
    }
    const audio = new MediaStream(stream.getAudioTracks());
    const meter = new Meter(context, audio, source === 'computer');
    if(!linked){playlist.reset();panel.render()}
    stopAudio();
    director.reset();
    if(linked)director.begin(true);else art.listeningIn=true;
    mode = linked ? 'link' : 'live';
    const sections = new Sections();
    const session = listening = {stream, context, meter, frame:meter.frame, sections,
      device, source:device ? $('device').selectedOptions[0].textContent : source === 'computer' ? 'Computer Audio' : 'External Mic', profile:sections.profile};
    session.microphone=source==='mic';
    session.useMatch=$('recognition').checked;
    if(session.useMatch && !linked)startMatch(session);
    session.timer = setInterval(() => monitor(session),150);
    if(session.microphone){
      session.unwatch=watchMic(session,{
        current:()=>listening===session,
        capture:()=>capture('mic'),
        replace:fresh=>{
          const next=new Meter(context,fresh,false);
          endMatch(session);
          session.meter.input.disconnect();
          session.stream.getTracks().forEach(t=>t.stop());
          Object.assign(session,{stream:fresh,meter:next,frame:next.frame,hasSignal:false,warned:false});
          if(session.useMatch&&!linked)startMatch(session);
        },
        stop:stopAudio,notice:notify
      });
    }else stream.getTracks().forEach(track => track.addEventListener('ended', () => {
      if (listening === session) stopAudio();
    },{once:true}));
    $('stop').hidden = false;
    $('level').hidden = false;
    $('level').value = 0;
    $(source).setAttribute('aria-pressed','true');
    renderTransport();
    if (!linked) track({title:session.source},'Listening');
    else updateStatus();
    pauseMotion(false);
  } catch (error) {
    stream?.getTracks().forEach(t => t.stop());
    if (context) context.close().catch(() => {});
    if(run!==requestId)return;
    if (error.name === 'NotAllowedError') notify('Access was canceled or blocked. Allow audio in your browser and try again.');
    else if (error.name === 'NotFoundError') notify('No audio device found. Check your input and try again.');
    else notify(error.message || 'Could not open this audio source.');
  } finally {
    startButton.disabled = false;
  }
}

for (const id of ['computer','mic']) {
  $(id).onclick = () => {
    if (listening && !listening.player && listening.meter.computer === (id==='computer')) { stopAudio(); return; }
    selected = id;
    $('inputTitle').textContent = $(id).textContent;
    $('routing').hidden=id!=='computer';
    $('device').value='';
    $('deviceLabel').hidden=true;
    $('deviceNote').textContent='Use Stereo Mix or a loopback input without sharing a tab, if available. Listing devices briefly requests microphone access. An audio indicator may appear.';
    $('room').hidden=id!=='computer';
    $('shareNote').hidden=id!=='computer'||!canShare;
    $('start').textContent=id==='computer'?'Share tab or screen':'Start listening';
    $('start').hidden=id==='computer' && !canShare;
    $('guide').textContent = id === 'computer' ?
      'Use a microphone near your speakers or select an audio input for live motion without tab sharing.' :
      'Audio is analyzed locally. The microphone stays on when you switch tabs or minimize Patina. Press Stop or Microphone again to turn it off.';
    if(id==='computer'&&host){
      $('guide').textContent='Analyze sound from other apps on this computer until you stop. Audio stays on this device. No microphone is used.';
      $('start').hidden=false;
      $('start').textContent='Start computer audio';
      $('shareNote').hidden=$('routing').hidden=true;
    }
    $('input').showModal();
  };
}
$('room').onclick=event=>{
  if(!event.isTrusted || !$('input').open || selected!=='computer')return;
  $('input').close();
  start('mic');
};
$('devices').onclick=async event=>{
  if(!event.isTrusted || !$('input').open || selected!=='computer')return;
  $('devices').disabled=true;
  $('start').disabled=true;
  let stream;
  try {
    stream=await capture('mic');
    if(!$('input').open || selected!=='computer')return;
    const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput' && d.deviceId && !['default','communications'].includes(d.deviceId));
    if(!$('input').open || selected!=='computer')return;
    const menu=$('device');
    menu.replaceChildren(new Option('Share a tab or screen',''));
    for(const d of inputs)menu.add(new Option(d.label||'Input '+menu.length,d.deviceId));
    const loop=inputs.find(d=>/stereo mix|loopback|스테레오 믹스|what u hear/i.test(d.label));
    if(loop)menu.value=loop.deviceId;
    else if(inputs.length)menu.selectedIndex=1;
    menu.onchange=()=>{
      $('start').textContent=menu.value?'Use this input':'Share tab or screen';
      $('start').hidden=!menu.value&&!canShare;
    };
    menu.onchange();
    $('deviceLabel').hidden=!inputs.length;
    $('deviceNote').textContent=loop?'Check your input, then start listening. No tab sharing is needed with this device.':
      'Pick a loopback input if your system provides one. Ordinary microphones hear the room. If none are available, use tab sharing.';
  } catch {
    $('deviceNote').textContent='Could not list inputs. Allow microphone access to list devices, or share a tab.';
  } finally {
    stream?.getTracks().forEach(t=>t.stop());
    $('devices').disabled=$('start').disabled=false;
  }
};
$('start').onclick = event => {
  if (!event.isTrusted || !$('input').open || !['computer','mic'].includes(selected)) return;
  $('input').close();
  if(host&&selected==='computer')systemInput();
  else start(selected);
};
const styleNames={
  liquid:'Liquid',haze:'Haze',ripple:'Ripples',prism:'Prism',spectral:'Spectrum',
  iris:'Iris',ink:'Ink',charcoal:'Charcoal',reed:'Reeds',arch:'Dune',tide:'Tide',lattice:'Mesh',
  veil:'Veil',braid:'Braid',fan:'Fan'
};
for(const [cut,name] of Object.entries(styleNames)){
  const option=document.createElement('button');
  option.type='button';
  option.textContent=name;
  option.dataset.form=cut;
  option.onclick=()=>{
    if(mode==='idle'){mode='preview';syncDisplay()}
    if(paused)pauseMotion(false);
    director.decided=true;
    art.listeningIn=false;
    art.regenerate(deck.pick(cut));
    forceFrame=true;
    $('about').close();
  };
  $('patterns').appendChild(option);
}
$('help').onclick=()=>{
  for(const button of $('patterns').children)
    button.setAttribute('aria-pressed',String(button.dataset.form===art.design.cut));
  $('about').showModal();
  $('about').scrollTop=0;
};
for (const button of document.querySelectorAll('.close')) button.onclick = () => button.closest('dialog').close();

function openLibrary() {
  $('song').value = current.artist !== undefined ? current.title : '';
  $('artist').value = current.artist || '';
  $('message').textContent = '';
  $('results').replaceChildren();
  $('library').showModal();
  if ($('song').value && !listening) $('search').requestSubmit();
}
for (const id of ['track','find','palette']) $(id).onclick = openLibrary;
$('library').onclose = () => coverSearch?.abort();

async function choose(info, url) {
  coverSearch?.abort();
  coverSearch = new AbortController();
  const signal = coverSearch.signal;
  const sourceAtStart = linked || listening;
  const keyAtStart = linked?.key;
  $('message').textContent = 'Reading colors…';
  try {
    const colors = await getPalette(url, AbortSignal.any([signal,AbortSignal.timeout(10000)]));
    signal.throwIfAborted();
    if ((linked || listening)!==sourceAtStart || linked?.key!==keyAtStart) {
      $('message').textContent='The source changed. Select a cover again.';
      return;
    }
    if (linked) {
      linked.request?.abort();
      linked.label = 'Custom cover';
      linked.manual = true;
    }
    if (listening) {
      listening.manual = true;
      endMatch(listening);
      listening.match = null;
    }
    track({...info,cover:url.startsWith('blob:') ? '' : url}, listening ? 'Live audio' : 'Preview');
    if (paused) pauseMotion(false);
    if (linked) updateStatus();
    else if (!listening){mode = 'preview';syncDisplay()}
    if(linked)colourMemory.learn(colors);
    setColors(colors);
    if(!linked && !listening)regenerate();
    $('library').close();
  } catch {
    if (!signal.aborted) $('message').textContent = 'Could not read this image. Try another cover.';
  }
}

$('search').onsubmit = async event => {
  event.preventDefault();
  coverSearch?.abort();
  coverSearch = new AbortController();
  const signal = coverSearch.signal;
  const results = $('results');
  results.replaceChildren();
  $('message').textContent = 'Searching MusicBrainz…';
  try {
    const title = $('song').value.trim();
    const artist = $('artist').value.trim();
    const sameTrack = title === current.title && artist === current.artist;
    const direct = sameTrack && current.cover ? [current] : [];
    const catalog = await searchCovers(title, artist, sameTrack ? current.album : '',
      AbortSignal.any([signal, AbortSignal.timeout(14000)])).catch(error => {
        if (!direct.length) throw error;
        return [];
      });
    const matches = direct.concat(catalog.filter(item => item.cover !== direct[0]?.cover));
    signal.throwIfAborted();
    $('message').textContent = matches.length ? 'Loading covers…' : 'No results. Try another title.';
    let pending = matches.length;
    for (const info of matches) {
      const item = document.createElement('button');
      const image = new Image();
      image.alt = '';
      image.draggable=false;
      image.crossOrigin = 'anonymous';
      item.hidden = true;
      const finish = ok => {
        if (signal.aborted) return;
        if (ok) item.hidden = false;
        else item.remove();
        pending--;
        if (ok) $('message').textContent = 'Choose a cover';
        if (!pending && !results.childElementCount) $('message').textContent = 'No covers available. Try another title.';
      };
      image.onload = () => finish(true);
      image.onerror = () => {
        if (info.releaseCover && image.src !== info.releaseCover) {
          image.src = info.releaseCover;
        } else finish(false);
      };
      image.src = info.cover;
      item.append(image, document.createTextNode([info.album || info.title,info.artist].filter(Boolean).join(' · ')));
      item.onclick = () => choose(info, image.src);
      results.append(item);
    }
  } catch {
    if (!signal.aborted) $('message').textContent = 'Search unavailable. Please try again.';
  }
};
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { notify('Full screen is unavailable in this browser.'); }
};
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  $('fullscreen').title = label;
  $('fullscreen').setAttribute('aria-label', label);
});




import {tags,picture,catalog,worker,fingerprint,fingerprintFile} from './local.js?v=21';
import {study,studies,wav} from './studies.js';

let personal=[], pendingFile, demoPrints, revision=0, saving=false;
const ready=catalog('getAll').then(items=>{personal=items;}).catch(()=>{});
function renderTracks(){
  $('registered').replaceChildren();
  for(const item of personal){
    const row=document.createElement('div');
    const text=document.createElement('span');
    text.textContent=[item.title,item.artist].filter(Boolean).join(' · ');
    const remove=document.createElement('button');
    remove.textContent='Remove';
    remove.onclick=()=>removeTracks(item.id);
    row.append(text,remove);
    $('registered').append(row);
  }
  $('clearFiles').hidden=!personal.length;
  $('clearFiles').disabled=saving;
  if(!personal.length)$('registered').textContent='No saved tracks';
}
function refreshMatch(){
  if(listening?.matcher){
    const s=listening;
    endMatch(s);
    if(s.match && !personal.some(item=>item.id===s.match))matchResult(s,null);
    startMatch(s);
  }
}
async function removeTracks(id){
  if(!confirm(id ? 'Remove this fingerprint and cover?' : 'Remove all your registered tracks from this browser?'))return;
  try {
    if(id)await catalog('delete',id);
    else await catalog('clear');
  } catch {
    if(personal.some(i=>(!id||id===i.id)&&!i.temporary)) {
      $('fileNote').textContent='Could not remove saved data. Try again.';
      return;
    }
  }
  personal=personal.filter(item=>id && item.id!==id);
  revision++;
  renderTracks();refreshMatch();
}
$('clearFiles').onclick=()=>removeTracks();
$('files').onclick=async()=>{
  $('library').close();
  await ready;
  renderTracks();
  $('tracks').showModal();
};
$('pick').onclick=()=>$('soundFile').click();
$('artPick').onclick=()=>$('newImage').click();
function showPicture(){
  $('fileCover').hidden=!pendingFile?.cover;
  if(pendingFile?.cover)$('fileCover').src=pendingFile.cover;
  else $('fileCover').removeAttribute('src');
}
$('soundFile').onchange=async e=>{
  const files=Array.from(e.target.files);
  const file=files[0];e.target.value='';
  if(!file)return;
  if(files.length>1){
    pendingFile=null;
    $('details').hidden=true;
    $('fileNote').textContent='Opening '+files.length+' tracks…';
    startQueue(files.map(file=>({file})),0);
    return;
  }
  pendingFile={file};
  const draft=pendingFile;
  $('details').hidden=true;
  $('fileNote').textContent='Reading track…';
  const info=await tags(file).catch(()=>({title:file.name}));
  const art=info.image ? await picture(info.image).catch(()=>null) : null;
  if(pendingFile!==draft)return;
  Object.assign(draft,{album:info.album||''},art);
  $('fileTitle').value=info.title;
  $('fileArtist').value=info.artist||'';
  $('fileNote').textContent=art?'Embedded cover found.':'No readable cover. Choose one or use live colors.';
  showPicture();
  $('details').hidden=false;
};
$('newImage').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  const draft=pendingFile;
  if(!file||!draft)return;
  try{
    const result=await picture(file);
    if(pendingFile!==draft)return;
    Object.assign(draft,result);showPicture();
    $('fileNote').textContent='Cover updated.';
  }catch{$('fileNote').textContent='Try another image.';}
};
function fileInfo(){
  const {album,cover,colors}=pendingFile;
  return {title:$('fileTitle').value.trim()||pendingFile.file.name,artist:$('fileArtist').value.trim(),album,cover,colors};
}
$('saveFile').onclick=async()=>{
  if(!pendingFile || saving || !$('details').reportValidity())return;
  const info=fileInfo(), file=pendingFile.file;
  const before=revision;
  saving=true;
  for(const id of ['saveFile','pick','clearFiles','artPick'])$(id).disabled=true;
  $('fileNote').textContent='Creating a local fingerprint…';
  try{
    const pairs=await fingerprintFile(file);
    if(before!==revision)throw Error('Library changed. Register again to save this track.');
    const hash=await crypto.subtle.digest('SHA-256',pairs);
    const id=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
    const item={...info,id,pairs};
    try{await catalog('put',item);}
    catch{item.temporary=true;}
    personal=[item,...personal.filter(row=>row.id!==id)];
    $('fileNote').textContent=item.temporary?'Storage unavailable. Saved in this tab only.':'Registered. Play the song near your microphone to match it.';
    refreshMatch();
  }catch(err){$('fileNote').textContent=err.message||'Cannot register this file.';}
  finally{
    saving=false;
    for(const id of ['saveFile','pick','clearFiles','artPick'])$(id).disabled=false;
    renderTracks();
  }
};
$('tracks').onclose=()=>{
  pendingFile=null;
  $('details').hidden=true;
  $('details').reset();
  showPicture();
  if(!saving)$('fileNote').textContent='';
};
$('details').onsubmit=e=>{
  e.preventDefault();
  if(pendingFile)startQueue([{file:pendingFile.file,info:fileInfo()}],0);
};
for(const [i,item] of studies.entries()){
  const b=document.createElement('button'), dot=document.createElement('i'),time=document.createElement('small');
  dot.style.background='linear-gradient(125deg,'+item.colors.slice(0,3).join(',')+')';
  time.textContent='Play · 0:22';
  b.append(dot,item.title,time);
  b.onclick=()=>startQueue(studyList,i);
  $('samples').append(b);
}

async function playFile(file,info,entry,autoplay){
  coverSearch?.abort();
  $('tracks').close();
  const player=$('localAudio').cloneNode(false);
  $('localAudio').replaceWith(player);
  const url=URL.createObjectURL(file);
  player.src=url;
  player.hidden=true;
  const context=new AudioContext();
  const meter=new Meter(context,player,true);
  const gain=context.createGain();
  gain.gain.value=volume/100;
  meter.input.connect(gain).connect(context.destination);
  const session=listening={context,meter,frame:meter.frame,player,url,entry,gain,wantsPlay:autoplay};
  renderTransport();
  mode='file';
  $('stop').hidden=false;
  track(info,info.id?'Study':'Local file');
  setColors(info.colors||tint(info.title));
  pauseMotion(false);
  regenerate();
  for(const name of ['play','pause','durationchange','timeupdate','ended']){
    player.addEventListener(name,()=>{if(session===listening)renderTransport();});
  }
  player.onended=()=>{
    if(session!==listening)return;
    $('status').textContent='Ended';
    skip(1);
  };
  player.onplay=()=>{session.wantsPlay=true;if(session===listening)$('status').textContent=info.id?'Study':'Local file';};
  player.onpause=()=>{if(session===listening)$('status').textContent='Paused';};
  // A local track without artwork keeps its generated palette until track change.
  player.onerror=()=>{if(session===listening){syncDisplay();failEntry(entry,session.wantsPlay)}};
  if(!autoplay){$('status').textContent='Press play';return}
  try{await Promise.all([context.resume(),player.play()]);}
  catch(e){if(session===listening){
    if(e.name==='NotAllowedError')notify('Press play to resume.');
    else failEntry(entry,true);
  }}
}

function matchResult(session,id){
  if(session!==listening || linked || session.manual)return;
  const item=id && [...studies,...personal].find(t=>t.id===id);
  if(item){
    if(session.match===id)return;
    session.match=id;
    track(item,'Local match');
    setColors(item.colors||(session.microphone?colourMemory.next(session.profile):mood(session.profile,session.sections.index)));
    regenerate();
  }else if(session.match){
    session.match=null;
    track({title:session.source},'Live colors');
    setColors(session.microphone?colourMemory.next(session.profile):mood(session.profile,session.sections.index));
    regenerate();
  }
}
async function startMatch(session){
  const marker=session.matchVersion=(session.matchVersion||0)+1;
  try{
    await ready;
    demoPrints ||= Promise.all(studies.map(async (s,i)=>({id:s.id,pairs:await fingerprint(study(i))})));
    const defaults=await demoPrints;
    await session.context.audioWorklet.addModule('./tap.js');
    if(session!==listening||marker!==session.matchVersion)return;
    const matcher=session.matcher=worker();
    const tap=session.inputTap=new AudioWorkletNode(session.context,'local-tap',{numberOfOutputs:0});
    matcher.postMessage({job:'catalog',items:defaults.concat(personal.map(({id,pairs})=>({id,pairs})))});
    matcher.onmessage=e=>{if(matcher===session.matcher)matchResult(session,e.data.id);};
    matcher.onerror=()=>{if(session===listening)notify('Local matching unavailable. Live colors are still active.');};
    tap.port.onmessage=e=>{
      if(session===listening && matcher===session.matcher && !linked)
        matcher.postMessage({samples:e.data,rate:session.context.sampleRate},[e.data.buffer]);
    };
    session.meter.input.connect(tap);
  }catch{if(session===listening)notify('Live colors are active. Local matching is unavailable here.');}
}

$('compact').onclick=()=>{
  const s=linked;
  if(!s?.key || s.compact || s.type!=='YouTube')return;
  s.resume={index:s.index,position:s.position||0};
  s.compact=true;
  s.playing=false;
  s.ready=false;
  s.dispose();
  $('dock').hidden=true;
  updateStatus();
  notify('Video stopped. Use Computer Audio or External Mic, or press Play to reopen.');
};
function attachPlayer(session,source,previous) {
  session.source=source;
  const sync=data=>{
    if(session!==linked||session.compact||session.source!==source)return;
    if(data.ended){
      if(nativeStep(1))return;
      session.playing=session.wantsPlay=false;
      if(playlist.next())skip(1);
      else updateStatus();
      return;
    }
    if(data.blocked)session.wantsPlay=false;
    if(data.blocked)notify('Playback blocked. Press Play again or use the small player.');
    Object.assign(session,data);
    if(data.ready)updateStatus();
    if(Number.isFinite(data.volume) && !volumeDragging){
      if(!session.gotVolume && volumeSet){
        session.gotVolume=true;
        session.command('volume',volume);
      }else{
        session.gotVolume=true;
        showVolume(data.volume);
      }
    }
    renderTransport();
  };
  $('dock').hidden=false;
  $('dock').classList.toggle('sound',source.type==='SoundCloud');
  const report=info=>{
    if(session!==linked||session.source!==source||session.compact)return;
    // Let the current YouTube callback finish before loading another video.
    if(info.error)queueMicrotask(()=>onItem(session,info));
    else onItem(session,info);
  };
  if(previous){
    session.command=previous.command;
    session.dispose=previous.dispose;
    session.player=previous;
    if(previous.loadVideo(source,report,sync))return;
    previous.dispose();
  }
  const player=openPlayer(source,$('player'),report,sync);
  session.player=player;
  session.command=player.command;
  session.dispose=player.dispose;
  renderTransport();
}

let volume=72, audible=72, volumeSet=false, volumeDragging=false, seeking=false, queueVersion=0;
const studyList=studies.map((info,i)=>({info,make:()=>wav(study(i))}));
function showVolume(v){
  volume=Math.round(Math.min(100,Math.max(0,v)));
  if(volume)audible=volume;
  $('volume').value=String(volume);
  $('volume').style.setProperty('--fill',volume+'%');
  $('volume').title=volume+'%';
  $('mute').title=volume?'Mute':'Unmute';
  $('mute').setAttribute('aria-label',$('mute').title);
  $('speaker').setAttribute('d', volume===0?'M16 9l6 6m0-6-6 6':volume<45?'M16 8q4 4 0 8':'M16 8q4 4 0 8m3-11q7 7 0 14');
}
function changeVolume(value){
  volumeSet=true;
  showVolume(value);
  if(linked)linked.command('volume',volume);
  else if(listening?.gain)listening.gain.gain.setTargetAtTime(volume/100,listening.context.currentTime,.018);
}
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function renderTransport(){
  syncDisplay();
  signalUI();
  const local=listening?.player;
  $('transport').hidden=!!(listening && !local && !linked);
  $('transport').toggleAttribute('data-cover',!!linked?.compact);
  const playing=linked?.playing || (local && !local.paused && !local.ended);
  $('prev').disabled=!!playlist.active&&!nativeStep(-1)&&!playlist.next(-1);
  $('next').disabled=!!playlist.active&&!nativeStep(1)&&!playlist.next(1);
  $('play').disabled=!!linked && !linked.compact && !linked.ready && !linked.error;
  const prompt=playing?'Pause':'Play';
  if($('play').dataset.state!==prompt){
    $('play').dataset.state=prompt;
    $('play').setAttribute('aria-label',prompt);
    $('play').querySelector('path').setAttribute('d',playing?'M6 5h3v14H6ZM15 5h3v14h-3Z':'M7 4v16l13-8Z');
  }
  $('play').title=linked||local ? prompt : 'Play a sound study';
  const seconds=local?.currentTime??linked?.position??0;
  const total=local?.duration??linked?.duration;
  const seek=$('seek');
  seek.hidden=!!linked?.compact || !Number.isFinite(total)||total<=0;
  if(!seek.hidden && !seeking){
    seek.value=1000*seconds/total;
    seek.style.setProperty('--fill',seek.value/10+'%');
    seek.title=stamp(seconds)+' / '+stamp(total);
    seek.setAttribute('aria-valuetext',seek.title);
    const entry=linked?.entry||listening?.entry;
    if(entry&&Math.floor(entry.duration)!==Math.floor(total)){
      entry.duration=total;
      panel?.refresh(entry);
    }
  }
  panel?.sync(playing,seconds,total,seeking);
}
$('mute').onclick=()=>changeVolume(volume?0:audible);
$('volume').oninput=e=>changeVolume(Number(e.target.value));
$('volume').onpointerdown=()=>{volumeDragging=true;};
$('seek').onpointerdown=()=>{seeking=true;};
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{volumeDragging=false;seeking=false;});
$('seek').oninput=e=>{
  const total=listening?.player?.duration??linked?.duration;
  if(!Number.isFinite(total))return;
  const position=e.target.value*total/1000;
  e.target.style.setProperty('--fill',e.target.value/10+'%');
  if(linked)linked.command('seek',position);
  else if(listening?.player)listening.player.currentTime=position;
};
$('play').onclick=()=>{
  if(linked){
    if(linked.error)return activate(linked.entry);
    linked.blocked=false;
    linked.wantsPlay=!linked.playing;
    if(!host&&syncBox.checked&&canShare&&!asked&&!listening&&linked.wantsPlay&&navigator.userActivation?.isActive){
      asked=true;
      $('device').value='';
      start('computer');
    }
    if(!linked.playing)pauseMotion(false);
    if(linked.compact){
      linked.compact=false;
      linked.gotVolume=false;
      const src={...linked.source,resume:linked.resume};
      attachPlayer(linked,src);
      updateStatus();
      return;
    }
    linked.command(linked.playing?'pause':'play');
    return;
  }
  const player=listening?.player;
  if(!player)return playlist.active?activate(playlist.active):startQueue(studyList,0);
  if(player.paused)Promise.all([listening.context.resume(),player.play()]).catch(()=>notify('Press play again to resume.'));
  else player.pause();
};
function nativeStep(direction){
  return linked?.type==='SoundCloud' && (direction===1?linked.index+1<linked.count:linked.index>0);
}
function skip(direction){
  if(nativeStep(direction))return linked.command(direction===1?'next':'prev');
  if(!playlist.active&&playlist.items.length)return activate(playlist.items[0]);
  if(!playlist.active)return startQueue(studyList,direction===1?0:studyList.length-1);
  const next=playlist.next(direction);
  if(next)activate(next);
}
$('prev').onclick=()=>skip(-1);
$('next').onclick=()=>skip(1);
function startQueue(entries,index,autoplay=true){
  if(!entries[index])return;
  asked=false;
  playlist.reset(entries,index);
  activate(playlist.active,autoplay,true);
}
function failEntry(entry,autoplay,restricted=false){
  if(!entry||entry!==playlist.active||entry.failed)return;
  entry.failed=true;
  const next=playlist.next();
  if(next)activate(next,autoplay);
  else panel.render();
  const message=!next?'No more playable tracks. Retry or add a track.':
    restricted?'Skipped a track that YouTube blocks in embedded players.':'Skipped an unavailable track.';
  panel.note(message);
  notify(message);
}
function remove(entry){
  const i=playlist.items.indexOf(entry);
  if(i<0)return;
  const active=entry===playlist.active;
  playlist.items.splice(i,1);
  if(!active)return panel.render();
  if(!playlist.items.length)return release();
  const remaining=playlist.items;
  const next=remaining.slice(i).find(e=>!e.failed)||remaining.slice(0,i).reverse().find(e=>!e.failed);
  const playing=linked?.playing||linked?.wantsPlay||(listening?.player&&!listening.player.paused);
  if(next)activate(next,!!playing);
  else{
    playlist.active=null;
    unlink(false);stopAudio();panel.render();
  }
}
async function activate(entry,autoplay=true,replace=false){
  if(!entry||!playlist.items.includes(entry))return;
  if(autoplay&&!matchMedia('(prefers-reduced-motion: reduce)').matches)pauseMotion(false);
  const keepInput=!!linked && !replace && entry.source && listening && !listening.player;
  const previous=!replace&&autoplay&&entry.source?.type==='YouTube'&&linked?.type==='YouTube'&&
    !linked.compact&&linked.ready ? linked.player : null;
  if(previous)linked.request?.abort();
  else unlink(false);
  if(keepInput)listening.meter.rhythm.reset();
  else if(!previous)stopAudio();
  coverSearch?.abort();
  const version=++queueVersion;
  entry.failed=false;
  playlist.active=entry;
  panel.render(true);
  if(entry.source){
    const source=entry.source;
    $('link').setAttribute('aria-pressed','true');
    $('stop').hidden=false;
    mode='link';
    const session=linked={entry,type:source.type,playing:false,wantsPlay:autoplay};
    track({...entry.info,title:entry.info.title||source.type},'Loading player…');
    attachPlayer(session,{...source,autoplay},previous);
    return;
  }
  if(!entry.info){
    const meta=await tags(entry.file).catch(()=>({title:entry.file.name}));
    const art=meta.image ? await picture(meta.image).catch(()=>null) : null;
    if(version!==queueVersion)return;
    entry.info={title:meta.title,artist:meta.artist,album:meta.album,...art};
  }
  if(version===queueVersion)playFile(entry.make?entry.make():entry.file,entry.info,entry,autoplay);
}
panel=createSheet(playlist,{activate,remove,start:startQueue,transport:renderTransport});
panel.now(current,currentColors);
showVolume(volume);
renderTransport();

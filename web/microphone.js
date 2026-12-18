// A silent room or a hidden tab does not end a microphone session.
// Reopen a lost device only while the original session still has permission.
export function watchMic(session,{current,capture,replace,stop,notice},env=globalThis){
  const {document,navigator}=env;
  const listeners=new AbortController();
  const opts={signal:listeners.signal};
  let disposed=false,busy=false,timer,attempt=0,resuming=false;
  const valid=()=>!disposed && current();
  const track=()=>session.stream.getAudioTracks()[0];
  function later(){
    if(!valid()||timer||busy)return;
    timer=setTimeout(()=>{timer=null;void repair()},Math.min(15000,500*2**Math.min(5,attempt++)));
  }
  async function repair(){
    if(!valid()||busy||document.hidden||track()?.readyState==='live')return;
    busy=true;
    let fresh;
    try{
      let permission;
      try{permission=await navigator.permissions?.query({name:'microphone'})}catch{}
      if(!valid()||document.hidden)return;
      if(permission?.state!=='granted'){
        stop();notice('Microphone disconnected. Choose Microphone to start again.');
        return;
      }
      fresh=await capture();
      if(!valid())return;
      if(fresh.getAudioTracks()[0]?.readyState!=='live')throw Error('No live microphone');
      replace(fresh);
      fresh=null;
      attempt=0;
      watch();
      notice('Microphone reconnected.');
    }catch(error){
      if(!valid())return;
      if(['NotAllowedError','SecurityError'].includes(error.name)){
        stop();notice('Microphone access ended.');
      }else if(attempt<=1)notice('Waiting for the microphone to reconnect…');
    }finally{
      fresh?.getTracks().forEach(t=>t.stop());
      busy=false;
      if(valid()&&!document.hidden&&track()?.readyState!=='live')later();
    }
  }
  function resume(){
    if(!valid()||document.hidden)return;
    if(track()?.readyState!=='live'){later();return}
    const context=session.context;
    if(!resuming && (context.state==='suspended'||context.state==='interrupted')){
      resuming=true;
      context.resume().catch(()=>{}).finally(()=>{resuming=false});
    }
  }
  function watch(){
    const input=track();
    input?.addEventListener('ended',later,{...opts,once:true});
    input?.addEventListener('unmute',resume,opts);
    resume();
  }
  document.addEventListener('visibilitychange',resume,opts);
  document.addEventListener('pointerdown',resume,opts);
  env.addEventListener('focus',resume,opts);
  env.addEventListener('pageshow',resume,opts);
  navigator.mediaDevices?.addEventListener?.('devicechange',resume,opts);
  session.context.addEventListener('statechange',resume,opts);
  watch();
  return ()=>{disposed=true;listeners.abort();clearTimeout(timer)};
}

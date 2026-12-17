import { PlaybackWatch } from './rhythm.js?v=29';
// Resolve only supported public links, discarding tracking parameters.
export function parseLink(raw) {
  const lines = raw.trim().split(/\s+/);
  if (lines.length > 1) {
    if (lines.length > 50) throw Error('Use up to 50 videos at a time.');
    const items = lines.map(parseLink);
    if (items.some(item=>item.type !== 'YouTube' || !item.id))
      throw Error('Use one playlist link, or paste individual YouTube videos on separate lines.');
    return {type:'YouTube',id:items[0].id,queue:items.slice(1).map(i=>i.id)};
  }
  let url;
  try { url = new URL(raw.includes('://') ? raw : 'https://' + raw); }
  catch { throw Error('Paste a YouTube or SoundCloud link.'); }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw Error('Use a public HTTPS link.');
  if (host === 'youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path[0] : ['shorts','live','embed'].includes(path[0]) ?
      path[1] : url.searchParams.get('v');
    const list = url.searchParams.get('list');
    const index=Number(url.searchParams.get('index'));
    const valid = /^[\w-]{11}$/.test(id || '');
    const playlist = /^[\w-]{10,100}$/.test(list || '') && !/^RD/.test(list);
    if (!valid && !playlist && list && /^RD/.test(list)) throw Error('YouTube Mix is personalized. Use a public playlist or paste individual video links.');
    if (valid || playlist) return {type:'YouTube', id:valid ? id : '', list:playlist ? list : '', mix:!!list && !playlist,...(playlist&&Number.isSafeInteger(index)&&index>0?{index:index-1}:{})};
    throw Error('Use a YouTube video link or a public playlist.');
  }
  if (host === 'api.soundcloud.com' && /^(tracks|playlists)$/.test(path[0]) && /^\d+$/.test(path[1]))
    return {type:'SoundCloud', url:'https://api.soundcloud.com/' + path[0] + '/' + path[1]};
  if (host === 'soundcloud.com' && path.length>=2 && path.every(p=>/^[a-z\d_-]+$/i.test(p)))
    return {type:'SoundCloud', url:'https://soundcloud.com/' + path.join('/')};
  throw Error('Use a public YouTube or SoundCloud link. For other services, try Computer Audio.');
}

const libraries = new Map();
function library(type) {
  if (libraries.has(type)) return libraries.get(type);
  const yt = type === 'YouTube';
  const task = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      libraries.delete(type);
      reject(Error('The player could not load. Check your connection or try another source.'));
    };
    const timeout = setTimeout(fail,12000);
    const ready = () => { clearTimeout(timeout); resolve(); };
    if (yt) window.onYouTubeIframeAPIReady = ready;
    else script.onload = ready;
    script.onerror = fail;
    script.src = yt ? 'https://www.youtube.com/iframe_api' : 'https://w.soundcloud.com/player/api.js';
    document.head.append(script);
  });
  libraries.set(type,task);
  return task;
}

export function songDetails(raw, fallback='') {
  const clean = (raw || '').replace(/\s*[(\[][^)\]]*(?:official|audio|video|lyric|visualizer|뮤직비디오|M\/?V)[^)\]]*[)\]]/gi,'')
    .replace(/\s*\|.*$/,'').replace(/\s+(?:official\s+)?(?:M\/?V|official video)$/i,'').trim();
  const parts = /- (?:Topic|주제)$/i.test(fallback) ? [clean] : clean.split(/\s+[-–—]\s+(?![^()]*\))/);
  const artist = parts.length > 1 ? parts.shift() : fallback.replace(/\s*(- (?:Topic|주제)|VEVO|official)$/i,'').trim();
  return {title:parts.join(' – '), artist};
}

// The player stays visible. Only track metadata and transport events cross
// the frame boundary. The embedded recording is never fetched or decoded here.
export function openPlayer(source, container, emit, sync) {
  const yt = source.type === 'YouTube';
  let disposed = false, ready = false, player, timer, watchdog, lastKey, lastState, lastTitle, lastArtist;
  const report = (key, info, playing) => {
    if (disposed || !key) return;
    if (key !== lastKey || lastState !== playing || info.title && info.title !== lastTitle || info.artist && info.artist !== lastArtist) emit({key,...info,playing});
    lastKey = key;
    lastTitle = info.title;
    lastArtist = info.artist;
    lastState = playing;
  };
  const watch=new PlaybackWatch();
  let failed=false, ended=false, loading=false, updateVideo;
  const stalled=()=>error({data:'stalled'});
  function expectPlay(){
    watch.arm(performance.now());
    if(yt)player.playVideo();else player.play();
  }
  const error = (event) => {
    if(failed||disposed)return;
    failed=true;watch.stop();clearInterval(timer);
    clearTimeout(watchdog);
    if (!disposed) emit({code:event?.data,error:'Player unavailable. Try a public, embeddable track or playlist.'});
  };
  library(source.type).then(()=>{
    if (disposed) return;
    const listOnly = yt && !source.id;
    const mount = document.createElement(yt && !listOnly ? 'div' : 'iframe');
    container.replaceChildren(mount);
    watchdog = setTimeout(()=>error({data:'timeout'}),12000);
    if (yt) {
      updateVideo = (p,eventState) => {
        if (disposed || failed || !p?.getPlayerState) return;
        const state = eventState ?? p.getPlayerState();
        const data = p.getVideoData?.() || {};
        // The previous video may still report ENDED while loadVideoById is pending.
        // Keep the startup timeout active, even if the old position stays at EOF.
        if(loading){
          if(state!==1 || (data.video_id && data.video_id!==source.id)){
            if(watch.tick(performance.now(),-1,0,!document.hidden&&navigator.onLine!==false))return stalled();
            return;
          }
          loading=false;
        }
        if(watch.tick(performance.now(),state,p.getCurrentTime?.(),!document.hidden&&navigator.onLine!==false))return stalled();
        const ids = p.getPlaylist?.();
        const index = p.getPlaylistIndex?.() ?? -1;
        sync({volume:p.isMuted?.() ? 0 : p.getVolume?.(),position:p.getCurrentTime?.(),
          duration:p.getDuration?.(), index, count:ids?.length || 1});
        if (state === 0) {
          if(!ended){ended=true;lastState=false;sync({ended:true})}
          return;
        }
        if(state===1)ended=false;
        if (state === 3) return;
        const id = data.video_id || ids?.[index] || source.id;
        if (!/^[\w-]{11}$/.test(id || '') || (lastKey && state !== 1 && lastKey !== id)) return;
        const info = songDetails(data.title, data.author);
        report(id,{...info, id, topic:/- (?:Topic|주제)$/i.test(data.author||''), cover:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}, state===1);
      };
      const vars = {origin:location.origin, playsinline:1, controls:0};
      if (source.queue) vars.playlist = source.queue.join(',');
      if (source.list) Object.assign(vars,{listType:'playlist',list:source.list});
      if (listOnly) {
        mount.title = 'YouTube playlist';
        mount.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        mount.src = 'https://www.youtube.com/embed/videoseries?' + new URLSearchParams({...vars, enablejsapi:1});
      }
      player = new window.YT.Player(mount,{
        width:'100%',height:'100%',...(listOnly ? {} : {videoId:source.id,playerVars:vars}),
        events:{
          onReady:e=>{
            if (disposed||failed) return;
            clearTimeout(watchdog);
            ready = true;
            sync({ready:true});
            if(source.resume){
              const {index,position}=source.resume;
              if(index>0)e.target.playVideoAt(index);
              else expectPlay();
              if(position>0)e.target.seekTo(position,true);
            }else {updateVideo(e.target);if(source.autoplay&&!disposed&&!failed)expectPlay();}
            if(!disposed&&!failed)timer = setInterval(()=>updateVideo(e.target),450);
          },
          onStateChange:e=>updateVideo(e.target,e.data),
          onAutoplayBlocked:()=>{
            if(disposed||failed)return;
            watch.stop();
            sync({blocked:true});
          },
          onError:error
        }
      });
    } else {
      mount.title = 'SoundCloud player';
      mount.allow = 'autoplay';
      mount.src = 'https://w.soundcloud.com/player/?' + new URLSearchParams({
        url:source.url,auto_play:'false',show_comments:'false',visual:'false',color:'#514f4c'
      });
      const Widget = window.SC.Widget;
      player = Widget(mount);
      let seq = 0,scState=5,scPosition=0;
      const update = playing => {
        player.getCurrentSoundIndex(index=>sync({index}));
        player.getVolume(volume=>sync({volume}));
        player.getDuration(ms=>sync({duration:ms/1000}));
        const n = ++seq;
        player.getCurrentSound(sound => {
          if (!sound || n !== seq || disposed) return;
          report(String(sound.id),{...songDetails(sound.title,sound.user?.username),
            cover:sound.artwork_url?.startsWith('https://') ? sound.artwork_url : ''},playing);
        });
      };
      player.bind(Widget.Events.READY,()=>{
        ready=true;
        sync({ready:true});
        clearTimeout(watchdog);
        player.getSounds(songs=>sync({count:songs.length}));
        update(false);
        if(source.autoplay)expectPlay();
        timer=setInterval(()=>{
          if(!disposed&&!failed&&watch.tick(performance.now(),scState,scPosition,!document.hidden&&navigator.onLine))stalled();
        },500);
      });
      player.bind(Widget.Events.PLAY_PROGRESS, e=>{scPosition=e.currentPosition/1000;sync({position:scPosition})});
      player.bind(Widget.Events.PLAY,()=>{scState=1;update(true)});
      player.bind(Widget.Events.PAUSE,()=>{scState=2;update(false)});
      player.bind(Widget.Events.FINISH,()=>{watch.stop();scState=0;update(false);sync({ended:true})});
      player.bind(Widget.Events.ERROR,()=>error({data:'track'}));
    }
  }).catch(()=>error({data:'library'}));
  // Keep the player that received the user's first Play gesture for the queue.
  function loadVideo(next,reportItem,reportState){
    if(!yt||disposed||!ready||!next.autoplay||!next.id||next.type!=='YouTube'||
        typeof player.loadVideoById!=='function')return false;
    clearInterval(timer);
    source=next;
    emit=reportItem;
    sync=reportState;
    lastKey=lastState=lastTitle=lastArtist=undefined;
    failed=ended=false;
    loading=true;
    watch.arm(performance.now());
    try{player.loadVideoById(next.id)}
    catch{return false}
    if(!disposed&&source===next)sync({ready:true});
    if(!disposed&&!failed&&source===next){
      timer=setInterval(()=>updateVideo(player),450);
    }
    return true;
  }
  function command(action,value) {
    if(disposed || failed || !ready)return;
    switch(action) {
      case 'play': expectPlay();break;
      case 'pause': watch.stop();yt ? player.pauseVideo() : player.pause();break;
      case 'prev': yt ? player.previousVideo() : player.prev();break;
      case 'next': yt ? player.nextVideo() : player.next();break;
      case 'volume':
        if(yt && value>0)player.unMute();
        player.setVolume(Math.min(100,Math.max(0,value)));
        sync({volume:value});
        break;
      case 'seek': player.seekTo(yt ? value : value*1000,true); break;
    }
  }
  function dispose() {
    disposed = true;
    clearInterval(timer);
    clearTimeout(watchdog);
    if (!yt && player) for (const event of ['READY','PLAY','PAUSE','FINISH','ERROR','PLAY_PROGRESS']) player.unbind(window.SC.Widget.Events[event]);
    try{player?.destroy?.()}catch{}
    container.replaceChildren();
  }
  return {dispose,command,loadVideo};
}

// A separate, visible, cued-only iframe reads the public list. The playing
// iframe remains mounted, so an import cannot interrupt the current track.
export async function readPlaylist(list,box,signal){
  await library('YouTube');
  if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  return new Promise((resolve,reject)=>{
    const mount=document.createElement('iframe');
    mount.title='YouTube playlist preview';
    mount.width='100%';mount.height='200';
    mount.src='https://www.youtube.com/embed/videoseries?'+new URLSearchParams({
      enablejsapi:1,list,origin:location.origin,playsinline:1,autoplay:0
    });
    box.replaceChildren(mount);
    let p,interval,deadline,last='',stable=0,done=false;
    const abort=()=>finish(null,new DOMException('Cancelled','AbortError'));
    function finish(ids,err){
      if(done)return;
      done=true;
      clearTimeout(deadline);clearInterval(interval);
      signal.removeEventListener('abort',abort);
      p?.destroy?.();mount.remove();
      if(ids?.length)resolve(ids);
      else reject(err||Error('Playlist unavailable. Use a public playlist or paste individual links.'));
    }
    function check(target){
      if(done)return;
      const ids=target?.getPlaylist?.()?.filter(id=>typeof id==='string'&&/^[\w-]{11}$/.test(id));
      if(!ids?.length)return;
      const sig=ids.join(',');
      if(sig!==last){last=sig;stable=Date.now()}
      if(Date.now()-stable>350)finish(ids);
    }
    signal.addEventListener('abort',abort,{once:true});
    deadline=setTimeout(()=>finish(last?last.split(','):null),12500);
    try{
      p=new window.YT.Player(mount,{events:{
        onReady:e=>{
          if(done)return;
          check(e.target);
          setTimeout(()=>{
            if(!done&&!last)e.target.cuePlaylist?.({listType:'playlist',list});
          },1200);
        },
        onStateChange:e=>{if(e.data===1)e.target.pauseVideo();check(e.target)},
        onError:e=>{check(e.target);if(!last&&e.data===153)finish(null)}
      }});
      interval=setInterval(()=>check(p),180);
    }catch(err){finish(null,err)}
  });
}

import {parseLink, songDetails, readPlaylist} from './players.js?v=291';

// Identity belongs to a queue entry, not to the video ID. A song can occur twice.
export class Queue {
  items=[];
  active=null;
  loop=false;
  get index(){return this.items.indexOf(this.active)}
  reset(entries=[],at=0){
    this.items=entries.slice();
    this.active=this.items[at]||null;
  }
  move(entry,to){
    const i=this.items.indexOf(entry);
    if(i<0||to<0||to>=this.items.length||i===to)return false;
    this.items.splice(i,1);
    this.items.splice(to,0,entry);
    return true;
  }
  next(direction=1,wrap=this.loop){
    const n=this.items.length,from=this.index;
    for(let i=1;i<=n;i++){
      const p=from+i*direction;
      if(!wrap&&(p<0||p>=n))break;
      const item=this.items[(p+n)%n];
      if(item&&!item.failed)return item;
    }
    return null;
  }
  shuffle(){
    const pool=this.items.filter(e=>e!==this.active);
    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    if(this.active)pool.unshift(this.active);
    this.items=pool;
  }
}

const video=id=>({source:{type:'YouTube',id},info:{cover:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}});
export async function links(text,box,signal,resolve=readPlaylist){
  const source=parseLink(text.trim());
  if(source.type!=='YouTube')return {entries:[{source,info:{title:'SoundCloud'}}],at:0};
  let ids=[source.id,...(source.queue||[])],at=0,warning='';
  if(source.list){
    try{
      ids=await resolve(source.list,box,signal);
      if(!ids.length)throw Error('This playlist is empty or unavailable.');
      at=ids[source.index]&&(!source.id||ids[source.index]===source.id)
        ?source.index:Math.max(0,ids.indexOf(source.id));
      if(source.id&&ids[at]!==source.id)ids.unshift(source.id);
    }catch(err){
      if(!source.id||signal.aborted)throw err;
      ids=[source.id];
      warning='Playlist unavailable. Only the linked track was added.';
    }
  }
  if(source.mix)warning='Personalized mixes open as a single track.';
  if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  return {entries:ids.map(video),at,warning};
}

// Ask YouTube for metadata only as rows become visible. Failure leaves an
// identifiable thumbnail, never an instruction to skip a playable video.
export function visibleMetadata(root,refresh){
  const waiting=new Map();
  let busy=0;
  async function pump(){
    while(busy<3&&waiting.size){
      const [e]=waiting.keys();
      waiting.delete(e);
      if(e.info?.title||e.lookedUp)continue;
      e.lookedUp=true;
      busy++;
      try{
        const target=new URL('https://www.youtube.com/oembed');
        target.search=new URLSearchParams({format:'json',url:'https://www.youtube.com/watch?v='+e.source.id});
        const res=await fetch(target,{credentials:'omit',signal:AbortSignal.timeout(6500)});
        if(!res.ok)continue;
        const data=await res.json();
        if(!e.info.title){
          Object.assign(e.info,songDetails(data.title,data.author_name));
          refresh(e);
        }
      }catch{}finally{busy--}
    }
  }
  const observer=new IntersectionObserver(changes=>{
    for(const {target,isIntersecting} of changes){
      const e=target.entry;
      if(isIntersecting&&target.isConnected)waiting.set(e,true);
      else waiting.delete(e);
    }
    pump();
  },{root,rootMargin:'80px'});
  return {watch(row){if(row.entry.source?.id&&!row.entry.info?.title)observer.observe(row)},
    reset(){observer.disconnect();waiting.clear()}};
}

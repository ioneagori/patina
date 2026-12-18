// Keep display power management separate from capture and playback permissions.
export function screenKeeper(native, page=document, browser=navigator, lifecycle=window){
  let active=false, away=false, requested=false, pending=false, lock=null, retry;
  const visible=()=>active && !away && page.visibilityState==='visible';
  function later(){
    // Respect power-saving decisions and avoid requesting a lock every frame.
    if(visible() && !retry)retry=setTimeout(()=>{retry=null;refresh()},30000);
  }
  async function refresh(){
    const wanted=visible();
    if(native){
      if(wanted===requested)return;
      try{
        native.postMessage(wanted?'display:on':'display:off');
        requested=wanted;
        return;
      }catch{native=null}
    }
    if(!wanted){
      clearTimeout(retry);
      retry=null;
      const old=lock;
      lock=null;
      if(old)await old.release().catch(()=>{});
      return;
    }
    if(lock||pending||retry||!browser.wakeLock?.request)return;
    pending=true;
    try{
      const next=await browser.wakeLock.request('screen');
      if(!visible()){await next.release();return}
      if(next.released){later();return}
      lock=next;
      next.addEventListener('release',()=>{
        if(lock!==next)return;
        lock=null;
        later();
      },{once:true});
    }catch{later()}
    finally{
      pending=false;
      // The page may have become visible again during a pending release.
      if(visible()&&!lock&&!retry)void refresh();
    }
  }
  page.addEventListener('visibilitychange',refresh);
  lifecycle.addEventListener('pagehide',()=>{away=true;void refresh()});
  lifecycle.addEventListener('pageshow',()=>{away=false;void refresh()});
  return enabled=>{
    if(active===!!enabled)return;
    active=!!enabled;
    void refresh();
  };
}

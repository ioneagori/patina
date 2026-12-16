import {links, visibleMetadata} from './queue.js?v=28';

const $=id=>document.getElementById(id);
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function make(parent,name,cls,text){
  const el=document.createElement(name);
  el.className=cls;
  if(text!=null)el.textContent=text;
  return parent.appendChild(el);
}
function button(parent,cls,label,text,fn){
  const b=make(parent,'button',cls,text);
  b.title=label;
  b.setAttribute('aria-label',label);
  b.onclick=fn;
  return b;
}

export function createSheet(q,actions){
  const sheet=$('sheet'),rows=$('rows'),dock=$('dock'),form=$('appendForm');
  const map=new Map(),metadata=visibleMetadata(rows,refresh);
  let open=false,editing=false,expanded=null,request,last,drag=null;
  const note=text=>$('queueNote').textContent=text;
  // Keep the native player mounted. Moving its iframe between parents would reload it.
  function position(){
    sheet.classList.toggle('has-player',!dock.hidden);
    if(!open||dock.hidden){dock.style.transform='';return}
    const box=$('artSlot').getBoundingClientRect();
    const scale=Math.max(1,Math.min(box.width/dock.offsetWidth,box.height/dock.offsetHeight));
    const x=box.left+(box.width-dock.offsetWidth*scale)/2-dock.offsetLeft;
    const y=box.top-sheet.getBoundingClientRect().top+innerHeight-sheet.offsetHeight+
      (box.height-dock.offsetHeight*scale)/2-dock.parentElement.offsetTop-dock.offsetTop-1;
    dock.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
  }
  const observer=new ResizeObserver(position);
  for(const el of [dock,dock.parentElement,$('artSlot'),sheet])observer.observe(el);
  window.addEventListener('resize',position);
  function show(value){
    open=value;
    document.body.classList.toggle('queue-open',open);
    $('queueButton').setAttribute('aria-expanded',open);
    sheet.inert=!open;
    sheet.setAttribute('aria-hidden',!open);
    for(const el of document.querySelectorAll('footer>:is(.tools,.nowPlaying,#transport,#seek)'))el.inert=open;
    position();
    if(open){
      render(true);
      $('collapse').focus({preventScroll:true});
    }else{
      cancel();
      metadata.reset();
      $('queueButton').focus({preventScroll:true});
    }
  }
  $('queueButton').onclick=()=>show(true);
  $('collapse').onclick=()=>show(false);
  document.addEventListener('keydown',e=>{
    if(!open||e.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(!form.hidden)cancel();
    else show(false);
  });
  function refresh(e){
    const row=map.get(e);
    if(!row)return;
    const info=e.info||{};
    row.querySelector('.qName').textContent=info.title||e.file?.name||e.source?.id||'Untitled';
    row.querySelector('.qArtist').textContent=[info.artist,e.source?.type].filter(Boolean).join(' · ');
    const thumb=row.querySelector('.qThumb');
    if(info.cover&&thumb.dataset.url!==info.cover){
      thumb.dataset.url=info.cover;
      thumb.replaceChildren();
      const img=make(thumb,'img','');
      img.alt='';img.loading='lazy';img.onerror=()=>img.hidden=true;
      img.src=info.cover;
    }else if(!info.cover&&info.colors)thumb.style.background='linear-gradient(135deg,'+info.colors.join(',')+')';
    row.querySelector('.qTime').textContent=e.failed?'Skipped':e.duration?stamp(e.duration):'';
  }
  function move(e,to){
    if(!q.move(e,to))return;
    render();
    map.get(e).querySelector('.qHandle').focus({preventScroll:true});
    reveal(e);
  }
  function grip(row,e){
    const h=button(row,'qHandle','Move track '+(q.items.indexOf(e)+1)+' (Alt + ↑ / ↓)','');
    h.onkeydown=ev=>{
      if(!ev.altKey||!['ArrowUp','ArrowDown'].includes(ev.key))return;
      ev.preventDefault();
      move(e,q.items.indexOf(e)+(ev.key==='ArrowUp'?-1:1));
    };
    h.onpointerdown=ev=>{
      if(ev.button!==0)return;
      h.setPointerCapture(ev.pointerId);
      row.classList.add('dragging');drag={row};
    };
    h.onpointermove=ev=>{
      if(drag?.row!==row)return;
      const b=rows.getBoundingClientRect();
      if(ev.clientY<b.top+28)rows.scrollTop-=14;
      if(ev.clientY>b.bottom-28)rows.scrollTop+=14;
      const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.row');
      drag.target?.classList.remove('drop-before','drop-after');
      drag.target=target;
      if(target&&target!==row)target.classList.add(target.offsetTop<row.offsetTop?'drop-before':'drop-after');
    };
    h.onlostpointercapture=h.onpointercancel=h.onpointerup=ev=>{
      if(drag?.row!==row)return;
      const target=drag.target;
      drag=null;
      row.classList.remove('dragging');
      target?.classList.remove('drop-before','drop-after');
      if(target&&ev.type==='pointerup')move(e,q.items.indexOf(target.entry));
    };
  }
  function reveal(e){
    const el=map.get(e);
    if(!el)return;
    const y=el.getBoundingClientRect().top-rows.getBoundingClientRect().top;
    if(y<0||y+el.offsetHeight>rows.clientHeight)rows.scrollTop+=y-(rows.clientHeight-el.offsetHeight)/2;
  }
  function render(scroll=false){
    actions.transport();
    if(!q.items.length&&open&&!form.hidden)cancel();
    if(!open)return;
    drag=null;
    metadata.reset();map.clear();
    const n=q.items.length,part=document.createDocumentFragment();
    $('count').textContent=n+(n===1?' track':' tracks');
    $('mixList').disabled=n<2;
    $('editList').disabled=!n;
    if(!n){editing=false;expanded=null}
    $('editList').setAttribute('aria-pressed',editing);
    $('editList').textContent=editing?'Done':'Edit';
    q.items.forEach((e,i)=>{
      const active=q.active===e;
      const row=make(part,'div','row'+(active?' active':'')+(e.failed?' failed':''));
      row.entry=e;map.set(e,row);row.setAttribute('role','listitem');
      grip(row,e);
      const select=button(row,'qSelect','Play track '+(i+1),'',()=>{
        if(active&&!e.failed&&!$('play').disabled)$('play').click();
        else actions.activate(e);
      });
      select.removeAttribute('aria-label');
      if(active){
        select.setAttribute('aria-current','true');
        const bars=make(select,'span','bars');
        for(let j=0;j<4;j++)make(bars,'i','');
      }else make(select,'span','qIndex',i+1);
      make(select,'span','qThumb');
      const meta=make(select,'span','qMeta');
      make(meta,'span','qName');make(meta,'span','qArtist');
      make(row,'span','qTime');
      const edit=editing||expanded===e;
      const controls=make(row,'div','rowTools'+(edit?' expanded':''));
      if(edit){
        button(controls,'up','Move up','↑',()=>move(e,i-1)).disabled=!i;
        button(controls,'down','Move down','↓',()=>move(e,i+1)).disabled=i===n-1;
        button(controls,'remove','Remove from Patina','×',()=>actions.remove(e));
      }
      if(!editing)button(controls,'more','Track options',edit?'‹':'···',()=>{expanded=edit?null:e;render()});
      refresh(e);
      metadata.watch(row);
    });
    rows.replaceChildren(part);
    if(scroll||q.active!==last)reveal(q.active);
    last=q.active;
    note(editing?'Changes only affect this Patina queue.':'');
  }
  $('editList').onclick=()=>{expanded=null;editing=!editing;render()};
  $('repeat').onclick=()=>{$('repeat').setAttribute('aria-pressed',q.loop=!q.loop);actions.transport()};
  $('mixList').onclick=()=>{q.shuffle();render(true)};
  $('inks').onclick=()=>$('find').click();
  for(const [id,original] of [['back','prev'],['toggle','play'],['forward','next']]){
    $(id).append($(original).firstElementChild.cloneNode(true));
    $(id).onclick=()=>$(original).click();
  }
  $('scrub').oninput=$('seek').oninput;
  $('scrub').onpointerdown=$('seek').onpointerdown;
  function sync(playing,seconds,total,seeking){
    if(!open)return;
    sheet.classList.toggle('playing',!!playing);
    $('back').disabled=$('prev').disabled;
    $('forward').disabled=$('next').disabled;
    $('toggle').disabled=$('play').disabled;
    $('toggle').setAttribute('aria-label',playing?'Pause':'Play');
    $('toggle').querySelector('path').setAttribute('d',$('play').querySelector('path').getAttribute('d'));
    const scrub=$('scrub');
    scrub.disabled=$('seek').hidden;
    if(!seeking){
      scrub.value=scrub.disabled?0:$('seek').value;
      scrub.style.setProperty('--fill',scrub.value/10+'%');
      scrub.previousElementSibling.textContent=stamp(seconds||0);
      scrub.nextElementSibling.textContent=scrub.disabled?'–:––':stamp(total);
      scrub.setAttribute('aria-valuetext',scrub.previousElementSibling.textContent);
    }
  }
  function now(info,colors){
    $('songName').textContent=info.title||'No Track';
    $('byline').textContent=[info.artist,q.active?.source?.type].filter(Boolean).join(' · ');
    const img=$('largeCover');
    img.hidden=!info.cover;
    img.onerror=()=>img.hidden=true;
    if(!info.cover)img.removeAttribute('src');
    else if(img.getAttribute('src')!==info.cover)img.src=info.cover;
    $('inks').replaceChildren(...Array.from($('palette').children,c=>c.cloneNode()));
    for(let i=0;i<3;i++)sheet.style.setProperty('--tone'+(i+1),colors[i%colors.length]);
    if(open&&q.active)refresh(q.active);
  }
  function cancel(){
    request?.abort();request=null;
    form.hidden=true;
    form.querySelector('.primary').disabled=false;
    form.querySelector('span').textContent='';
    $('addTrack').focus({preventScroll:true});
  }
  $('cancelAdd').onclick=cancel;
  $('addTrack').onclick=()=>{
    if(!form.hidden)return cancel();
    form.hidden=false;
    $('moreLinks').focus();
  };
  form.onsubmit=async ev=>{
    ev.preventDefault();
    if(request)return;
    request=new AbortController();
    const {signal}=request,status=form.querySelector('span');
    status.textContent='Reading links…';
    form.querySelector('.primary').disabled=true;
    try{
      const {entries,at,warning}=await links($('moreLinks').value,form.querySelector('.reader'),signal);
      if(signal.aborted)return;
      cancel();
      $('moreLinks').value='';
      if(!q.items.length)actions.start(entries,at,false);
      else if(!q.active){q.items.push(...entries);actions.activate(entries[at],false)}
      else{q.items.push(...entries);render()}
      note(warning||'Added '+entries.length+(entries.length===1?' track.':' tracks.'));
    }catch(err){
      if(signal.aborted)return;
      request=null;
      form.querySelector('.primary').disabled=false;
      status.textContent=err.message;
    }
  };
  return {render,now,sync,refresh,note};
}

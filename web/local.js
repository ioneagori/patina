import {getPalette} from './cover.js?v=21';
// Parse common MP3 ID3v2.3/4 text and attached picture frames without uploading a file.
export async function tags(file){
  const info={title:file.name.replace(/\.[^.]+$/,''),artist:''};
  const head=new Uint8Array(await file.slice(0,10).arrayBuffer());
  if(String.fromCharCode(...head.slice(0,3))!=='ID3'||![3,4].includes(head[3]))return info;
  const number=(bytes,base)=>bytes.reduce((n,b)=>n*base+b,0);
  const len=Math.min(16000000,number(head.slice(6,10),128));
  const bytes=new Uint8Array(await file.slice(10,10+len).arrayBuffer());
  const base=head[3]===4?128:256;
  let offset=(head[5]&64)?number(bytes.slice(0,4),base)+(head[3]===3?4:0):0;
  while(offset+10<=bytes.length){
    const key=String.fromCharCode(...bytes.slice(offset,offset+4));
    const length=number(bytes.slice(offset+4,offset+8),base);
    if(!length || offset+10+length>bytes.length)break;
    const frame=bytes.subarray(offset+10,offset+10+length);
    offset+=length+10;
    const field={TIT2:'title',TPE1:'artist',TALB:'album'}[key];
    if(field && length<2048){
      const encoding=['windows-1252',frame[1]===254?'utf-16be':'utf-16le','utf-16be','utf-8'][frame[0]];
      const text=new TextDecoder(encoding).decode(frame.subarray(1)).replaceAll('\0','').trim();
      if(text)info[field]=text;
    }
    if(key==='APIC' && length<12000000){
      const end=frame.indexOf(0,1);
      if(end<2 || (info.image && frame[end+1]!==3))continue;
      const mime=new TextDecoder().decode(frame.subarray(1,end));
      if(!/^image\/(jpeg|png|webp|jpg)$/i.test(mime))continue;
      let i=end+2;
      if(frame[0]===1 || frame[0]===2){
        while(i+1<length && (frame[i]||frame[i+1]))i+=2;
        i+=2;
      }else{
        i=frame.indexOf(0,i)+1;
      }
      if(i>0 && i<length)info.image=new Blob([frame.slice(i)],{type:mime});
    }
  }
  return info;
}

export async function picture(blob) {
  const bitmap=await createImageBitmap(blob);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  canvas.getContext('2d').drawImage(bitmap,0,0,128,128);
  bitmap.close();
  const cover=canvas.toDataURL('image/jpeg',.84);
  const url=URL.createObjectURL(blob);
  try{return {cover,colors:await getPalette(url)};}finally{URL.revokeObjectURL(url);}
}

function db(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('patina-local-1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
export async function catalog(action,item){
  const database=await db();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=database.transaction('tracks',action==='getAll'?'readonly':'readwrite');
      const store=tx.objectStore('tracks');
      const req=item===undefined?store[action]():store[action](item);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {database.close();}
}
export const worker=()=>new Worker(new URL('./match-worker.js',import.meta.url),{type:'module'});
export function fingerprint(pcm){
  return new Promise((resolve,reject)=>{
    const job=worker();
    job.onmessage=e=>{job.terminate();resolve(e.data.pairs);};
    job.onerror=()=>{job.terminate();reject(Error('Could not analyze this file.'));};
    job.postMessage({job:'index',samples:pcm},[pcm.buffer]);
  });
}
export async function fingerprintFile(file){
  if(file.size>105000000)throw Error('For registration, choose a file under 100 MB.');
  const context=new OfflineAudioContext(1,1,11025);
  const buffer=await context.decodeAudioData(await file.arrayBuffer());
  if(buffer.duration<12 || buffer.duration>900)throw Error('Register a track between 12 seconds and 15 minutes.');
  const samples=new Float32Array(buffer.length);
  for(let c=0;c<buffer.numberOfChannels;c++){
    const channel=buffer.getChannelData(c);
    for(let i=0;i<samples.length;i++)samples[i]+=channel[i]/buffer.numberOfChannels;
  }
  const pairs=await fingerprint(samples);
  if(pairs.length<400)throw Error('Too little sound to recognize reliably.');
  return pairs;
}

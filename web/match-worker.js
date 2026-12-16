import {rate,print,indexPrint,match} from './fingerprints.js';
let entries=[], last=null, misses=0, confirmed=null;
const ring=new Float32Array(rate*8);
let cursor=0, count=0, phase=0, sum=0, n=0;
function scan(){
  const chunk=new Float32Array(ring.length);
  chunk.set(ring.subarray(cursor));
  chunk.set(ring.subarray(0,cursor),ring.length-cursor);
  const hit=match(entries,print(chunk));
  if(hit && hit===last && confirmed!==hit){
    confirmed=hit;
    postMessage({id:hit});
  }
  misses=hit ? 0 : misses+1;
  if(misses>=3 && confirmed){ confirmed=null; postMessage({id:null}); }
  last=hit;
}
self.onmessage=({data})=>{
  if(data.job==='index'){
    const pairs=print(data.samples);
    postMessage({pairs},[pairs.buffer]);
  }else if(data.job==='catalog'){
    entries=data.items.map(e=>({id:e.id,index:indexPrint(e.pairs)}));
  }else if(data.samples && entries.length){
    for(const s of data.samples){
      sum+=s; n++; phase+=rate;
      if(phase<data.rate) continue;
      phase-=data.rate;
      ring[cursor]=sum/n; sum=n=0;
      cursor=(cursor+1)%ring.length;
      if(++count>=rate*8 && count%(rate*4)===0)scan();
    }
  }
};

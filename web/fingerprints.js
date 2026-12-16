// Local landmark fingerprints. Keys combine two spectral peaks and a time gap.
// All inputs are mono at 11025 Hz. Only landmark keys and offsets are stored.
export const rate = 11025;
const size = 2048, step = 512, tau = 2 * Math.PI;
const win = new Float32Array(size), re = new Float32Array(size), im = new Float32Array(size);
const order = new Uint16Array(size), energy = new Float32Array(840);
const cos = new Float32Array(size/2), sin = new Float32Array(size/2);
for(let i=0;i<size;i++){
  win[i]=.5-.5*Math.cos(tau*i/(size-1));
  let k=i;
  for(let j=0;j<11;j++){ order[i]=2*order[i]+(k&1); k>>=1; }
  if(i<size/2){ cos[i]=Math.cos(tau*i/size); sin[i]=-Math.sin(tau*i/size); }
}
function peaks(data, offset) {
  let power=0;
  for(let i=0;i<size;i++){
    const s=data[offset+i];
    power+=s*s;
    re[order[i]]=s*win[i];
  }
  if(power < size*1e-8) return [];
  im.fill(0);
  for(let span=1;span<size;span*=2){
    const inc=size/(2*span);
    for(let a=0;a<size;a+=2*span){
      for(let j=a,k=0;j<a+span;j++,k+=inc){
        const b=j+span;
        const x=re[b]*cos[k]-im[b]*sin[k], y=re[b]*sin[k]+im[b]*cos[k];
        re[b]=re[j]-x; im[b]=im[j]-y;
        re[j]+=x; im[j]+=y;
      }
    }
  }
  let max=0;
  for(let i=20;i<840;i++){
    energy[i]=(re[i]*re[i]+im[i]*im[i])*Math.sqrt(i);
    if(energy[i]>max)max=energy[i];
  }
  const points=[];
  for(let i=22;i<838;i++){
    const v=energy[i];
    if(v < max*.001 || v<=energy[i-1] || v<=energy[i+1] || v<=energy[i-2] || v<=energy[i+2])continue;
    points.push(i);
  }
  points.sort((a,b)=>energy[b]-energy[a]);
  return points.slice(0,5);
}
export function print(data) {
  const frames=[], out=[];
  for(let i=0;i+size<=data.length;i+=step) frames.push(peaks(data,i));
  for(let i=0;i<frames.length;i++){
    for(let lag=1;lag<=3;lag++){
      const target=frames[i+lag*4];
      if(!target) continue;
      for(const a of frames[i].slice(0,4)){
        for(const b of target.slice(0,3)){
          if(Math.abs(a-b)<4)continue;
          const key=((a>>1)*512+(b>>1))*4+lag;
          out.push(key,i);
        }
      }
    }
  }
  return new Uint32Array(out);
}
export function indexPrint(pairs) {
  const map=new Map();
  for(let i=0;i<pairs.length;i+=2){
    const key=pairs[i];
    if(!map.has(key)) map.set(key,[]);
    const times=map.get(key);
    if(times.length<=70) times.push(pairs[i+1]);
  }
  return map;
}
function score(index, pairs) {
  const votes=new Map();
  for(let i=0;i<pairs.length;i+=2){
    const times=index.get(pairs[i]);
    if(!times || times.length>70) continue;
    for(const time of times){
      const offset=time-pairs[i+1];
      votes.set(offset,(votes.get(offset)||0)+1);
    }
  }
  let best=0, alignment=0;
  for(const [d,v] of votes){
    const score=v+(votes.get(d+1)||0);
    if(score>best){best=score;alignment=d;}
  }
  if(best<58)return 0;
  const anchors=new Set(), keys=new Set();
  for(let i=0;i<pairs.length;i+=2){
    const times=index.get(pairs[i]);
    if(!times || times.length>70)continue;
    const t=pairs[i+1]+alignment;
    if(times.includes(t)||times.includes(t+1)){anchors.add(pairs[i+1]);keys.add(pairs[i]);}
  }
  return anchors.size>=26 && keys.size>=35 ? best : 0;
}
export function match(entries, sample) {
  const ranked=entries.map(entry=>({id:entry.id,score:score(entry.index,sample)})).sort((a,b)=>b.score-a.score);
  const first=ranked[0];
  return first && first.score>Math.max(58,1.55*(ranked[1]?.score||0)) ? first.id : null;
}

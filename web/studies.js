// Three short original, deterministic synthesizer studies for the local catalog.
export const studies=[
  {id:'demo0',title:'Apricot glass',artist:'Patina',colors:['#f6bb82','#fa5119','#ff9b41','#ffe3bb','#ba3016']},
  {id:'demo1',title:'Cyanotype',artist:'Patina',colors:['#86c3df','#1471bc','#718ada','#e5f7ff','#073e89']},
  {id:'demo2',title:'After rain',artist:'Patina',colors:['#ffbe47','#f55282','#39b9ab','#ffdef0','#213377']}
];
const rate=11025;
export function study(track){
  let seed=74+track;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pcm=new Float32Array(rate*22), beat=[.49,.64,.39][track];
  const scale=[[0,2,4,7,9],[0,3,5,7,10],[0,2,5,7,9]][track];
  function note(start,pitch,gain,decay){
    const hz=440*Math.pow(2,(pitch-69)/12);
    for(let i=0,j=Math.floor(rate*start);i<rate*2 && j<pcm.length;i++,j++){
      const t=i/rate, p=2*Math.PI*t*hz;
      const env=Math.min(1,t*85)*Math.exp(-t*decay);
      pcm[j]+=gain*env*(Math.sin(p+.43*Math.sin(p*2)*env)+.22*Math.sin(p*3.004)+.11*Math.sin(p*5.01));
    }
  }
  for(let i=0;i<21/beat;i++){
    const key=48+track*2+[0,-5,-3,2][Math.floor(i/4)%4];
    if(i%2===0) note(i*beat,key-12,.22,2.5);
    note(i*beat,key+12+scale[Math.floor(rnd()*5)],.17,4);
    note((i+.5)*beat,key+24+scale[Math.floor(rnd()*5)],.1,7);
    note(i*beat,key+scale[(i+track)%5],.13,3.3);
  }
  return pcm;
}
export function wav(pcm){
  const bytes=new ArrayBuffer(44+pcm.length*2), view=new DataView(bytes);
  const word=(i,s)=>[...s].forEach((c,j)=>view.setUint8(i+j,c.charCodeAt(0)));
  word(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);word(8,'WAVEfmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);
  view.setUint16(34,16,true);word(36,'data');view.setUint32(40,pcm.length*2,true);
  pcm.forEach((v,i)=>view.setInt16(44+i*2,Math.min(1,Math.max(-1,v))*32767,true));
  return new Blob([bytes],{type:'audio/wav'});
}

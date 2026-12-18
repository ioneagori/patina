// On-device colour references only. No audio, images, URLs or song IDs.
const key='patina-colours-v1';
const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
const sets=[
 '155768 64bcb7 f2d5a7 e67456 25354e',
 '69508f f5aa9c f8ced0 392947 d2b3e3',
 '103f50 2098a3 7bdcbb fcdb79 ec9972',
 '874244 d97e68 fbcf95 c6c585 474737',
 '3147a0 7fbbe6 b7ddd5 f7b8a6 30334f',
 '214940 609478 d3da98 e4ae67 a44d49',
 'ae385a f6775e f5bc70 3e4568 9aa8d4',
 '293143 6785a6 b7c3cb f4dcb4 c89b6c',
 '826898 ac99da 93d4e6 1c637c e8c9df',
 '54352b bf6d3a eebf6c f5dcbd 698282',
 '204274 337cad 95dcca e4dfaa f89980',
 '582c55 ac447d e391af e7d8b5 91ad93',
 '868c3a bbc773 e4be72 d88451 595640',
 '35455b 62648f b790b3 d7adb3 e9cea7',
 '283e43 408677 82b291 f2e2bb e98c71',
 '392555 764ea3 cb7ea3 f4bc85 f9d6bb'
].map(row=>({colors:row.split(' ').map(s=>'#'+s),weights:[.34,.26,.19,.13,.08]}));
function hsl(c){
  const [r,g,b]=c.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
  const a=Math.max(r,g,b),z=Math.min(r,g,b),d=a-z,l=(a+z)/2;
  const h=d===0?0:a===r?(g-b)/d:a===g?(b-r)/d+2:(r-g)/d+4;
  return [(h*60+360)%360,d===0?0:d/(1-Math.abs(2*l-1)),l];
}
function hex(h,s,l){
  const a=s*Math.min(l,1-l);
  return '#'+[0,8,4].map(n=>{
    const k=(n+(h+720)/30)%12;
    return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
  }).join('');
}
function clean(colors,weights){
  if(!Array.isArray(colors)||!colors.length||colors.length>6||
    !colors.every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))return;
  const w=colors.map((_,i)=>Number.isFinite(weights?.[i])?clamp(weights[i]):1);
  const sum=w.reduce((a,b)=>a+b,0);
  if(!sum)return;
  return {colors:colors.map(c=>c.toLowerCase()),weights:w.map(v=>v/sum)};
}
function describe(set){
  const tones=set.colors.map(hsl);
  let source=0,light=0,sat=0,max=-1;
  tones.forEach(([,s,l],i)=>{
    const w=set.weights[i],power=s*(1-Math.abs(l*2-1));
    if(power*Math.sqrt(w)>max){max=power*Math.sqrt(w);source=i}
    light+=w*l;sat+=w*power;
  });
  return {tones,light,sat,hue:tones[source][0]};
}
const distance=(a,b)=>180-Math.abs(180-Math.abs(a-b));
export class ColourMemory {
  constructor(storage,random=Math.random){
    this.random=random;
    this.recent=[];
    this.count=0;
    this.saved=[];
    try{
      this.storage=storage??globalThis.localStorage;
      const items=JSON.parse(this.storage?.getItem(key)||'[]');
      if(Array.isArray(items))this.saved=items.slice(0,32).map(i=>clean(i?.colors,i?.weights)).filter(Boolean);
    }catch{}
  }
  learn(colors){
    const set=clean(colors,colors?.weights);
    if(!set)return;
    this.saved=[set,...this.saved.filter(s=>s.colors.join()!==set.colors.join())].slice(0,32);
    try{this.storage?.setItem(key,JSON.stringify(this.saved))}catch{}
  }
  next(p){
    const energy=clamp(.8*p.level+.65*p.beat+.26*(p.tempo||0)/160);
    const air=clamp(.7*p.brightness+.5*p.high+.17*p.sustain);
    const warm=clamp(.45+.55*(p.bass-p.high)+.28*energy-.32*air);
    const last=this.recent[0];
    const learned=this.saved.length && (this.count++%3!==2) &&
      this.saved.some(s=>s.colors.join()!==last?.id);
    const pool=learned?this.saved:sets;
    let best=-Infinity,choice;
    for(const [i,set] of pool.entries()){
      const tone=describe(set),id=set.colors.join();
      const heat=(1+Math.cos((tone.hue-32)*Math.PI/180))/2;
      const score=this.random()*.47+.18/(i+1)*Number(!!learned)
        -Math.abs(tone.light-(.37+.28*air))-.57*Math.abs(tone.sat-(.19+.45*energy))
        -.36*Math.abs(heat-warm)
        -this.recent.reduce((v,r,k)=>v+(r.id===id?3:Math.max(0,1-distance(tone.hue,r.hue)/74)*.78)/(1+k*.4),0);
      if(score>best){best=score;choice={set,tone,id}}
    }
    const {set,tone,id}=choice;
    // Rotate the whole set together so colour intervals survive a change of key.
    const neutral=tone.sat<.055;
    let turn=neutral?(last?.hue??this.random()*360)+137.5-tone.hue:
      24*(warm-.5)+16*(this.random()-.5);
    if(last && distance(last.hue,(tone.hue+turn+360)%360)<34)turn+=this.random()<.5?-46:46;
    const hue=(tone.hue+turn+720)%360;
    this.recent.unshift({hue,id});this.recent.length=Math.min(5,this.recent.length);
    const colors=tone.tones.map(([h,s,l],i)=>hex(
      neutral?hue+[-16,14,42,163,-36,70][i]:h+turn,
      neutral?.24+.25*energy:clamp(s*(.94+.32*energy),.06,.91),
      clamp(l+.12*(air-.42),.17,.84)));
    let weights=set.weights.map(w=>.82*w+.18/colors.length);
    if(colors.length<3||tone.tones.every(t=>Math.abs(t[2]-tone.light)<.105)){
      weights=weights.map(w=>w*.64);
      if(colors.length>4){colors.length=4;weights.length=4}
      colors.push(hex(hue-24,.46,.27),hex(hue+155,.68,.68));
      weights.push(.21,.15);
    }
    colors.weights=clean(colors,weights).weights;
    return colors;
  }
}

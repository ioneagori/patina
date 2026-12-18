// On-device colour references only. No audio, images, URLs or song IDs.
const key='patina-colours-v1';
const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
// Draw a fresh colour family, a shaded anchor and a pair of related accents.
// Keep the intervals coherent while varying the root, spread and lightness.
function generate(random,energy,air,previous){
  const root=previous==null?360*random():(previous+65+230*random())%360;
  const direction=random()<.5?-1:1;
  const spread=direction*(12+random()*34);
  const accent=direction*(random()<.28?55+random()*26:106+random()*90);
  const sat=.35+random()*.33+.18*energy;
  const mid=.37+random()*.17+.08*air;
  const offsets=[0,spread,-spread*.66,accent,spread*.4,accent-spread*.8];
  const levels=[mid,mid+.18,mid-.2,mid+.07,.72+.12*random(),mid-.09];
  const factors=[1,.82,.7,1.14,.52,.9];
  const colors=offsets.map((offset,i)=>hex(root+offset,
    clamp(sat*factors[i]+.12*(random()-.5),.2,.92),clamp(levels[i],.18,.84)));
  const weights=[.33,.23,.17,.12,.09,.06].map(w=>w*(.72+random()*.56));
  return clean(colors,weights);
}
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
    this.lastGenerated=false;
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
    const learned=this.saved.length && (this.lastGenerated||this.random()>=(last ? .68 : .4)) &&
      this.saved.some(s=>s.colors.join()!==last?.id);
    this.lastGenerated=!learned;
    const pool=learned?this.saved:Array.from({length:7},()=>generate(this.random,energy,air,last?.hue));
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
      24*(warm-.5)+(learned?48:16)*(this.random()-.5);
    if(last && distance(last.hue,(tone.hue+turn+720)%360)<34){
      const delta=(tone.hue+turn-last.hue+900)%360-180;
      turn+=(delta<0?-1:1)*(44+this.random()*35);
    }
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

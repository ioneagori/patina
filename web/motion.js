import {affinities} from './director.js?v=22';

// A round is 15 silhouettes. Each silhouette also has its own pool of
// variations, so one high affinity cannot exhaust a whole family at once.
const formOf=name=>name.split('-')[0];
const chooseOne=list=>list[Math.floor(Math.random()*list.length)];
const related=[
  ['haze','ripple','iris','tide'],
  ['prism','spectral','reed'],
  ['veil','liquid','braid'],
  ['ink','charcoal','arch'],
  ['lattice','fan']
];
export class PatternDeck {
  constructor(names,initial=names[0],storageKey=null){
    this.names=names;
    this.forms=[...new Set(names.map(formOf))];
    this.gap=Math.floor(this.forms.length/2);
    this.storageKey=storageKey;
    let saved;
    try{if(storageKey)saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
    const valid=(items,all)=>Array.isArray(items)&&items.length===new Set(items).size&&items.every(x=>all.includes(x));
    this.remaining=valid(saved?.remaining,this.forms)?saved.remaining:[];
    this.recent=valid(saved?.recent,this.forms)?saved.recent.slice(-this.gap):[];
    this.variants=valid(saved?.variants,names)?saved.variants:[];
    this.lastVariant={};
    for(const form of this.forms){
      const last=saved?.lastVariant?.[form];
      if(names.includes(last)&&formOf(last)===form)this.lastVariant[form]=last;
    }
    this.last=saved?.preview||initial;
    this.serial=Math.floor(Math.random()*10000000);
  }
  save(){
    if(!this.storageKey)return;
    const {remaining,recent,variants,lastVariant,preview}=this;
    try{localStorage.setItem(this.storageKey,JSON.stringify({remaining,recent,variants,lastVariant,preview}));}catch{}
  }
  // Previewing the player does not consume a music selection.
  opening(){
    const previous=formOf(this.last);
    const pending=this.remaining.length===1?this.remaining[0]:null;
    const pool=this.names.filter(n=>formOf(n)!==previous&&formOf(n)!==pending&&formOf(n)!==this.recent.at(-1));
    this.preview=this.last=chooseOne(pool.length?pool:this.names);
    this.save();
    return this.seed(this.preview);
  }
  pick(cut){
    if(!this.forms.includes(cut))throw Error('Unknown pattern');
    if(!this.remaining.length)this.remaining=this.forms.slice();
    // An explicit choice always works, even if already shown in this round.
    return this.take(cut);
  }
  next(profile,preferred){
    if(!this.remaining.length)this.remaining=this.forms.slice();
    let options=this.remaining.filter(form=>!this.recent.includes(form));
    if(!options.length)options=this.remaining.slice();
    const previous=formOf(this.last);
    if(options.length>1)options=options.filter(form=>form!==previous);
    const group=related.find(g=>g.includes(previous));
    const scores=profile?affinities(profile):null;
    const weights=options.map(form=>{
      const fit=scores?.[form];
      const mood=Number.isFinite(fit)?Math.exp(1.35*fit):1;
      return mood*(group?.includes(form) ? .14 : 1);
    });
    let draw=Math.random()*weights.reduce((a,b)=>a+b,0);
    const cut=options.find((_,i)=>(draw-=weights[i])<0)||options.at(-1);
    return this.take(preferred&&options.includes(formOf(preferred))?formOf(preferred):cut);
  }
  take(cut){
    let variants=this.variants.filter(n=>formOf(n)===cut);
    if(!variants.length){
      variants=this.names.filter(n=>formOf(n)===cut);
      this.variants.push(...variants);
    }
    const previous=this.lastVariant[cut];
    const choices=variants.filter(n=>n!==previous&&n!==this.last);
    const name=chooseOne(choices.length?choices:variants);
    this.variants.splice(this.variants.indexOf(name),1);
    this.remaining=this.remaining.filter(f=>f!==cut);
    this.recent=this.recent.filter(f=>f!==cut);
    this.recent.push(cut);
    if(this.recent.length>this.gap)this.recent.shift();
    this.lastVariant[cut]=this.last=name;
    this.save();
    return this.seed(name);
  }
  seed(name){
    this.serial=(this.serial+15485863)%70000027;
    return (1+this.serial)*this.names.length+this.names.indexOf(name);
  }
}

const limit = v => Math.max(0, Math.min(1,v));
function pigment(hue, saturation, light) {
  const a = saturation * Math.min(light,1-light);
  return '#' + [0,8,4].map(n => {
    const k = (n + (hue + 720) / 30) % 12;
    const c = light - a * Math.max(-1,Math.min(1,k-3,9-k));
    return Math.round(c * 255).toString(16).padStart(2,'0');
  }).join('');
}

// Relative spectral balance drives the palette, never the track's identity.
export function mood(p, section) {
  const {bass, mid, high, beat, tempo, brightness, level} = p;
  const warmth = limit(.37 + (bass - high)*.42 + .34*beat + .18*level - .36*brightness);
  const h = 215 + 165*warmth + 32*Math.sin(section*2.4 + mid*3) + 26*limit(tempo/160);
  const s = .52 + .37*limit(level*.6 + beat + high*.55);
  const separation = 32 + 73*brightness;
  return [pigment(h-separation,.72,.70),pigment(h,s,.54),
    pigment(h+separation,s*.86,.60),pigment(h+15,.73,.91),pigment(h-28,s*.94,.28)];
}

// Feed a short-term spectrum at 150 ms intervals. Changes must persist.
// Elapsed playing time also creates new phrases in a long, steady recording.
export class Sections {
  profile = {bass:0,mid:0,high:0,beat:0,level:0,tempo:0,brightness:0,sustain:0};
  quiet = 0;
  elapsed = 0;
  change = 0;
  index = 0;
  last = 0;
  live = 0;
  observe(f, now) {
    const dt = this.last ? Math.max(0,Math.min(350, now-this.last)) : 150;
    this.last = now;
    if (f.level < .055) {
      this.quiet += dt;
      if (this.quiet >= 1400) this.live = 0;
      return false;
    }
    this.quiet = 0;
    this.live += dt;
    this.elapsed += dt;
    const p = this.profile;
    for (const k in p) p[k] += ((f[k]||0)-p[k]) * (this.live <= 150 ? 1 : .09);
    if (this.live < 1200) return false;
    const total = p.bass+p.mid+p.high+.001;
    const signature = [p.bass/total,p.mid/total,p.high/total,p.level*.48,p.beat*.42,p.tempo/550];
    const distance = this.base ? signature.reduce((v,k,i)=>v+Math.abs(k-this.base[i]),0) : 0;
    this.change = Math.max(0,this.change + (distance>.34 ? dt : -dt*1.5));
    const newStart = this.live < 1600 && this.elapsed >= 4500;
    const span = Math.max(22000,Math.min(36000, 60000*48/(p.tempo || 96)));
    if (!this.base || newStart || (this.change > 2100 && this.elapsed >= 11000) || this.elapsed >= span) {
      this.index++;
      this.elapsed = this.change = 0;
      this.base = signature;
      return true;
    }
    return false;
  }
}

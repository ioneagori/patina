// A new track starts with a provisional composition. Only audible, measured
// frames enter the profile. Keep the chosen geometry stable across rests.
export const forms=['arch','ink','tide','lattice','veil','prism','braid','fan','reed','liquid','haze','ripple','iris','spectral','charcoal'];
export const families=forms.flatMap(name=>[0,1,2,3].map(i=>name+'-'+i));
const clamp=x=>Math.max(0,Math.min(1,x));

export function affinities(p) {
  const total=p.bass+p.mid+p.high+.001;
  const low=p.bass/total, body=p.mid/total, air=p.high/total;
  const light=clamp(p.brightness*.5+air*1.6);
  const hold=p.sustain||0;
  const rhythm=clamp(p.beat*2.8+.36*clamp((p.tempo-66)/100)+.32*(p.attack||0));
  return {
    liquid:1.15*hold+.86*body+.27*light+.31*(1-rhythm),
    haze:1.08*hold+.88*(1-rhythm)+.45*(1-p.level),
    ripple:1.38*low+.63*rhythm+.41*(1-light),
    iris:1.23*low+.93*(p.contrast||0)+.42*rhythm,
    spectral:1.13*light+.81*(p.attack||0)+.81*body,
    reed:1.02*body+.61*low+.49*hold+.48*p.level,
    fan:1.14*light+.79*hold+.78*(p.contrast||0),
    charcoal:.89*body+.58*low+.57*(p.contrast||0)+.3*rhythm,
    ink:1.3*body+.75*hold+.6*(p.contrast||0),
    veil:1.55*hold+.75*(1-rhythm)+.35*light,
    tide:1.55*low+.72*(1-light)+.42*hold,
    lattice:1.48*light+.75*rhythm+.34*(1-hold),
    prism:1.68*rhythm+.56*light+.52*(p.attack||0),
    braid:1.45*body+.66*light+.54*(1-rhythm),
    arch:1.12*low+.72*rhythm+.55*p.level
  };
}

export class SongDirector {
  constructor(deck,art){
    this.deck=deck;
    this.art=art;
    this.reset();
  }
  reset(){
    this.seconds=0;
    this.decided=false;
    this.stats={bass:0,mid:0,high:0,brightness:0,sustain:0,tempo:0,beat:0,level:0};
    this.square=this.attack=0;
    this.art.character=null;
    this.art.listeningIn=false;
  }
  begin(measured){
    this.reset();
    this.art.listeningIn=measured;
    if(!measured){
      this.art.regenerate(this.deck.next());
      this.decided=true;
    }
  }
  choose(p){
    this.decided=true;
    this.art.character=p;
    this.art.listeningIn=false;
    this.art.regenerate(this.deck.next(p));
  }
  sample(f,time){
    const dt=Math.max(0,Math.min(.1,time-(this.last??time)));
    this.last=time;
    if(!f.measured || f.level<.04 || !dt || this.decided)return;
    const p=this.stats;
    this.seconds+=dt;
    const k=dt/this.seconds;
    for(const key of Object.keys(p)) p[key]+=((f[key]||0)-p[key])*k;
    this.square+=(f.level*f.level-this.square)*k;
    this.attack+=(Math.max(0,...f.accents)-this.attack)*k;
    if(this.seconds<2.6)return;
    p.contrast=clamp(4*Math.sqrt(Math.max(0,this.square-p.level*p.level)));
    p.attack=this.attack;
    const scores=affinities(p);
    // A fitting opening can continue without a second cut.
    if(!this.art.listeningIn && scores[this.art.design.cut]>=Math.max(...Object.values(scores))-.18){
      this.decided=true;
      this.art.character=p;
    }else this.choose(p);
  }
  shuffle(){
    this.decided=true;
    this.art.listeningIn=false;
    this.art.regenerate(this.deck.next(this.art.character));
  }
}

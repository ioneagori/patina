import {accelerated} from './particles.js?v=293';
import {Wash} from './wash.js?v=27';
import {Coverage,dust,grainShape} from './coverage.js?v=25';
import { Contour } from './contour.js?v=16';
import { Current } from './currents.js';
import { createNoise3D } from './simplex-noise.js';

// Persistent grains react to transients while the underlying composition
// changes more slowly with spectral brightness and the estimated tempo.
const speeds={arch:.8,ink:.62,tide:.83,lattice:.86,veil:.59,prism:1.26,braid:1.12,fan:.82,reed:1.04,liquid:.58,haze:.58,ripple:1.27,iris:.71,spectral:1.17,charcoal:.92};
const TAU = 2 * Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;
function ramp(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function blend(a, b, t) {
  return a.map((v, i) => mix(v, b[i], t));
}

function pigments([base, accent, gray, light, dark]) {
  const stops = [blend(dark, gray, 0.31), gray, blend(base, light, 0.3),
    base, accent, blend(accent, dark, 0.49)];
  return Array.from({ length: 48 }, (_, i) => {
    const pos = i / 47 * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(pos));
    const color = blend(stops[k], stops[k + 1], pos - k);
    return color.map(Math.round);
  });
}




function composition(seed) {
  const random=randomFrom(seed);
  const preview=seed===4;
  const family=preview ? 'reed-0' : families[seed%families.length];
  const [cut, profile]=family.split('-');
  return {
    family, cut, profile:Number(profile),
    phase:preview?0:TAU*random(), frequency:.75+.5*random(),
    mirror:!preview && random()<.5,
    shift:preview?0:.25*(random()-.5),
     grain:.94+.1*random(),
    rib:15+random()*11, curl:.014+.025*random()
  };
}

import {families} from './director.js?v=22';
export {families};
export class Artwork {
  constructor(canvas) {
    this.gpu=accelerated(canvas);
    this.canvas=this.gpu?.canvas??canvas;
    this.ctx = this.gpu ? null : canvas.getContext('2d', { alpha: false });
    this.palette = ['#ECDECA', '#C6976B', '#B5B3B0', '#EEEAE6', '#41403E'].map(rgb);
    this.target = this.palette;
    this.inks = pigments(this.palette);
    this.coverage=new Coverage();
    this.wash=new Wash();
    this.soft=0;
    this.focusAmount=1;
    this.overlay=.55;
    this.screen=false;
    this.barHeight=72; // Initial footer, until ResizeObserver reports the active layout.
    this.fall=0;
    this.sandTime=0;
    this.airX=new Float32Array(1024);
    this.airY=new Float32Array(1024);
    this.travel = this.phase = this.lift = this.bass = this.mid = this.high = this.hit = 0;
    this.energy = this.pressure = this.kick = this.chord = this.shimmer = 0;
    this.intensity = this.quietFor = 0;
    this.contour=new Contour();
    this.awake=false;
    this.impact=0;
    this.beatTrail = new Float32Array(80);
    this.writeHead = 0;
    this.trailTime = 0;
    this.hold=0;
    this.pitch=.5;
    this.color = 0.4;
    this.pace = 0.5;
    this.current = new Current();

    this.regenerate(4);
  }

  setPalette(hexColors,instant=false) {
    // Adjacent values meet in the same lightness range. This avoids
    // laying the darkest and palest neutrals directly against each other.
    const order=hexColors.map((_,i)=>i);
    const values=hexColors.map(rgb);
    const light=c=>.27*c[0]+.6*c[1]+.13*c[2];
    const chroma=c=>Math.max(...c)-Math.min(...c);
    if(hexColors.weights){
      // Put small chromatic highlights on a crest instead of tightly
      // sandwiching them between two similar greys.
      const score=i=>light(values[i])+(hexColors.weights[i]<.1 && chroma(values[i])>=36?64:0);
      order.sort((i,j)=>score(i)-score(j));
    }
    const next=order.map(i=>{
      const c=values[i],l=light(c);
      const accent=hexColors.weights?.[i]<.1 && chroma(c)>=36;
      if(this.dark){
        // Keep each channel's relationship to the neutral axis. Lift
        // deep tones progressively and soften paper whites on charcoal.
        const target=49+.88*l-.00085*l*l+(accent?10:0);
        const saturation=Math.min(accent?1.32:1.08, target/Math.max(1,l-Math.min(...c)),
          (246-target)/Math.max(1,Math.max(...c)-l));
        return c.map((v,k)=>{
          const base=[17,18,20][k];
          return Math.max(0,(target+(v-l)*saturation-base)*255/(255-base));
        });
      }
      const factor=hexColors.weights?Math.min(1,218/Math.max(1,l)):1;
      return c.map(n=>Math.max(0,Math.min(255,(l+(n-l)*(accent?1.30:1))*factor)));
    });
    const weights=hexColors.weights ? order.map(i=>hexColors.weights[i]) : null;
    this.weightGoal=weights;
    if(instant||!weights||this.weights?.length!==weights.length)this.weights=weights;
    const prev=this.palette;
    this.palette=next.map((_,i)=>{
      const p=i*(prev.length-1)/Math.max(1,next.length-1);
      return blend(prev[Math.floor(p)],prev[Math.ceil(p)],p%1);
    });
    this.target=next;
    if(instant){this.palette=next;if(!this.weights)this.inks=pigments(next); }
  }

  regenerate(seedNumber) {
    // Retain the currently visible field, including an interrupted morph.
    if(this.paths)this.origin.set(this.paths);
    this.transition = this.paths ? 0 : 1;
    this.seed = seedNumber >>> 0;
    this.design = composition(this.seed);
    this.flow = createNoise3D(randomFrom(this.seed));
    this.asleep = false;
  }

  resize(width, height, scale) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    const gap = Math.max(3.3, Math.min(width / 285, height / 165), Math.sqrt(width * height / 59000));
    this.gap = gap;
    const gridScale=Math.max(1,Math.sqrt(width*height/(this.gpu?540000:330000)));
    this.columns = Math.ceil(width / (5.5*gridScale));
    this.rows = Math.max(60, Math.ceil(height / (8*gridScale)));
    const count = this.columns * this.rows;
    const perCell = Math.ceil(Math.min(this.gpu?365000:142000, this.canvas.width * this.canvas.height * (this.gpu ? .46 : .32)) / count);
    this.perCell = Math.max(2, perCell);
    this.frame = this.gpu ? this.canvas : this.ctx.createImageData(this.canvas.width, this.canvas.height);
    if(!this.gpu)this.coverage.resize(this.canvas.width*this.canvas.height,this.canvas.width);
    if(!this.gpu)this.wash.resize(this.canvas.width,this.canvas.height);
    this.bands = new Float32Array(this.columns);
    this.contour.resize(this.canvas.width);
    this.surface = new Float32Array(count*3);
    this.paths = new Float32Array(count*3);
    this.origin = new Float32Array(count*3);
    this.transition=1;
    this.grains = new Float32Array(count * this.perCell * 8);
    const random = randomFrom(this.seed);
    // Each grain persists across changes of shape. Positions and velocities
    // are in screen space, with a fixed settling point and individual inertia.
    for (let i = 0; i < this.grains.length; i += 8) {
      const col = Math.floor(i / (8 * this.perCell * this.rows));
      const home = (col + random()) / this.columns;
      this.grains[i] = home;
      this.grains[i + 1] = .902;
      this.grains[i + 4] = home;
      this.grains[i + 5] = random() + random() + random() - 1.5;
      this.grains[i + 6] = random() * 2 - 1;
      this.grains[i + 7] = random();
      this.grains[i + 1] += .12*this.grains[i + 5];
    }
    // A permanent depth, unrelated to the grain's moving x/y offsets.
    // Mesh knots have a round core in screen pixels, independent of aspect ratio.
    // Spread the core grains on a small sunflower disc. Others drift out freely.
    this.coreX=new Float32Array(this.perCell);
    this.coreY=new Float32Array(this.perCell);
    this.coreCount=Math.max(1,Math.round(this.perCell*.36));
    for(let j=0;j<this.coreCount;j++){
      const angle=2.399963*j;
      const radius=1.09*Math.sqrt(j/this.coreCount);
      this.coreX[j]=Math.cos(angle)*radius/width;
      this.coreY[j]=Math.sin(angle)*radius/height;
    }
    this.sandDepth=new Float32Array(count*this.perCell);
    for(let k=0;k<this.sandDepth.length;k++){
      this.sandDepth[k]=Math.min(1,-.29*Math.log(.007+.993*random()));
    }
    if(this.gpu)this.gpu.resize(this);
    this.asleep = false;
  }

  listen(audio, dt) {
    const follow = (current, value, rise, fall) =>
      mix(current, value, 1 - Math.exp(-dt / (value > current ? rise : fall)));
    const amplitude = clamp(audio.level);
    const active=audio.measured;
    // Lift is a transport state. Brief rests between notes must not collapse
    // the entire surface. Dynamics drive the currents inside it instead.
    this.quietFor=amplitude>.028?0:this.quietFor+dt;
    if(amplitude>.028)this.awake=true;
    if(this.quietFor>.58)this.awake=false;
    this.lift=follow(this.lift,this.awake?1:0,.34,.51);
    this.energy=follow(this.energy,amplitude,.16,.56);
    this.bass=follow(this.bass,audio.bass,.24,.63);
    this.mid=follow(this.mid,audio.mid,.28,.68);
    this.high=follow(this.high,audio.high,.17,.38);
    this.impact=follow(this.impact,active?clamp(.63*audio.beat+.45*audio.pressure+.24*Math.max(0,audio.accents[0])):0,.038,.24);
    const pulse=active ? audio.pulse||0 : 0;
    this.hit=follow(this.hit,clamp(audio.beat+.24*pulse),.052,.22);
    this.hold=follow(this.hold,audio.sustain||0,.34,.58);
    this.pitch=follow(this.pitch,audio.pitch??.5,.43,.43);
    this.pressure=follow(this.pressure,active?audio.pressure:0,.104,.36);
    this.kick=follow(this.kick,active?Math.max(0,audio.accents[0]):0,.09,.29);
    this.chord=follow(this.chord,active?Math.max(0,audio.accents[1]):0,.145,.34);
    this.shimmer=follow(this.shimmer,active?Math.max(0,audio.accents[2]):0,.087,.25);

    // Integrate positive speeds rather than tying displacement to loudness.
    // Stronger phrases carry grains farther without reversing on the next beat.
    const drive=clamp(.15*this.energy+.40*this.pressure+.35*this.hit+.26*this.kick+.24*this.chord);
    this.intensity=follow(this.intensity,drive,.135,.46);
    {
      const step=dt*this.lift;
      this.rate=follow(this.rate||1,Math.min(1.62,Math.max(.58,(audio.tempo||this.character?.tempo||108)/108)),.55,.69);
      const tempo=this.rate;
      const pace=(speeds[this.design.cut]||1)*tempo;
      this.travel+=step*pace*(.37+.88*this.intensity+2.06*this.impact+.42*this.high+.38*this.hold+.52*pulse);
      this.phase+=step*pace*(active ? .11+.32*this.intensity+.22*this.hold+.13*this.shimmer : .29);
    }
    this.contour.update(audio,dt,(.138+.059*this.intensity+.036*this.impact+.022*pulse)*this.lift);
    this.trailTime+=dt*80;
    while(this.trailTime>=1){
      this.trailTime--;
      this.writeHead=(this.writeHead+1)%80;
      this.beatTrail[this.writeHead]=active ? .36*this.pressure+.38*this.hit+.42*this.kick+.29*this.chord+.16*pulse : 0;
    }
    const spectrum=audio.spectrum;
    for(let i=0;i<this.columns;i++){
      const pos=i/this.columns;
      const bin=2*Math.pow(160,pos);
      const lo=Math.floor(bin*.8), hi=Math.ceil(bin*1.22);
      let total=0;
      for(let k=lo;k<=hi;k++)total+=spectrum[k];
      this.bands[i]=follow(this.bands[i],total/(255*(hi-lo+1)),.17,.39);

    }
  }

  echo(seconds) {
    const cursor=this.writeHead+80-seconds*80+this.trailTime;
    const lo=Math.floor(cursor);
    return mix(this.beatTrail[lo%80],this.beatTrail[(lo+1)%80],cursor-lo);
  }

  draw(time, audio, muted=false) {
    const dt = this.time === undefined ? 1 / 60 : Math.max(0, Math.min(.12, time - this.time));
    this.time = time;
    if(this.gpu?.failed){
      const next=this.canvas.cloneNode(false);
      this.canvas.replaceWith(next);this.canvas=next;
      this.gpu=null;this.ctx=next.getContext('2d',{alpha:false});this.width=0;
    }
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt((this.gpu?2110000:830000) / (width * height)));
    if (width !== this.width || height !== this.height || scale !== this.scale) {
      this.resize(width, height, scale);
    }
    const previous=this.fall;
    this.fall=clamp(previous+(muted?1.18:-1.04)*dt);
    if(this.asleep && audio.level<.002 && this.target===this.palette && this.weights===this.weightGoal && previous===this.fall)return;
    if(this.weights && this.weights!==this.weightGoal){
      const t=1-Math.exp(-dt*1.75);
      this.weights=this.weights.map((w,i)=>mix(w,this.weightGoal[i],t));
      if(this.weights.every((w,i)=>Math.abs(w-this.weightGoal[i])<.0005))this.weights=this.weightGoal;
    }
    if (this.target !== this.palette) {
      const amount = 1 - Math.exp(-dt * 1.38);
      this.palette = this.palette.map((c, i) => blend(c, this.target[i], amount));
      if (this.palette.every((c, i) => c.every((v, j) => Math.abs(v - this.target[i][j]) < 0.6))) {
        this.palette = this.target;
      }
      if(!this.weights)this.inks=pigments(this.palette);
    }
    this.listen(audio, dt);
    this.gathering=mix(this.gathering||0,this.listeningIn?1:0,1-Math.exp(-dt/(this.listeningIn ? .24 : .32)));
    this.asleep = audio.level < .002 && (this.lift < .002 || this.fall===1);
    this.transition=Math.min(1,this.transition+dt/2.15);
    this.render(dt);

  }

  render(dt) {
    const {design, phase, lift, grains, frame, rows, columns, perCell} = this;
    this.current.advance(this,dt);

    const pixels=frame.data;
    const gpu=this.gpu;
    if(!gpu)new Uint32Array(pixels.buffer).fill(this.dark?0xff000000:0xffffffff);
    const coverage=this.weights?this.coverage:null;
    const w=frame.width, h=frame.height;
    const boundary=h*(1-(this.barHeight||0)/this.height);
    if(!gpu){if(coverage)coverage.begin(boundary);else this.coverage.print.reset()}
    const fall=ramp(this.fall);
    const {airX,airY,sandDepth}=this;
    const quiet=1-ramp(lift)*(1-fall);
    const settled=ramp((quiet-.74)/.26);
    const bedHeight=4.5/this.height;
    const bedTop=boundary/h;
    this.sandTime+=dt*lift*(.86+.82*this.intensity+.38*this.high);
    const clock=this.sandTime;
    // Smooth independent paths. Every grain blends two different drifts
    // with its own offset and weight. No per-frame random respawning.
    for(let k=0;k<airX.length;k++){
      const a=k*2.39996+clock*(.53+(k%89)*.017);
      const b=k*1.18313-clock*(.49+(k%107)*.0132);
      airX[k]=Math.sin(a)*.7+Math.cos(b)*.3;
      airY[k]=Math.cos(a*.73+b*.11)*.42+Math.sin(b)*.58;
    }
    const unit=lift*Math.min(this.width,this.height);
    const sizeX=unit/this.width, sizeY=unit/this.height;



    const {lead,drag}=this.contour;
    // Ease the migration into a new shape. The signal remains live throughout.
    const response=mix(6.2,14.4,ramp(this.transition));
    const damping=Math.exp(-dt*response);
    const change=Math.sin(Math.PI*this.transition)**2;
    const exposure=Math.min(.84,.48+this.gap*design.grain*this.scale*.037);
    const lanes=Math.max(19,Math.round(this.width/design.rib));
    const {profile,cut}=design;
    const travel=this.travel, turn=travel*.48, round=['haze','iris','ripple'].includes(cut);
    const flutes=cut==='prism';
    grainShape(flutes||cut==='spectral');
    const mesh=cut==='lattice';
    const radial=['iris','ripple','haze','tide','fan'].includes(cut);
    // Keep deposited particles at native contrast. Only these two designs
    // have a translucent pigment layer of their own.
    const wash=cut==='liquid' ? .20 : cut==='haze' ? .10 : 0;
    this.soft=mix(this.soft,wash*lift,1-Math.exp(-dt*3));
    const character=this.character;
    const elasticity=character ? .82+.34*character.sustain+.16*character.mid : 1;
    const p=phase*.73+design.phase;
    const hold=this.hold*elasticity;
    const clarity=.6*this.shimmer+.4*this.high;
    const low=this.bass*.64+this.kick*.36;
    const open=.48*this.chord+.52*this.mid;
    const cycle=(phase+.45*this.sandTime);
    const waves=1.1+profile*.28+design.frequency*.28;
    const ribs=Math.max(10,Math.round(this.width/(37+profile*6)));
    const clusters=4+profile;
    const floorY=1-(this.barHeight||0)/this.height;
    const topY=Math.min(.14,80/this.height),usable=Math.max(.28,floorY-topY);
    const view=Math.min(1,Math.max(.58,floorY+.065));
    let i=0;
    for(let col=0;col<columns;col++){
      const u=(col+.5)/columns, v=design.mirror?1-u:u;
      const edge=ramp(Math.min(u,1-u)*8);
      const spin=TAU*v*design.frequency;
      const x=v-design.shift;
      const hill=Math.max(0,1-4*(x-.5)**2);
      const drift=Math.sin(spin-p*.91);
      const fold=Math.cos(spin*1.51+p*.8);
      const ripple=this.echo(.018+.76*v);
      const tone=this.bands[col];
      const focus=Math.exp(-16*(v-this.pitch)**2);
      const bank=bedTop;
      const cell=u*63, bin=cell|0;
      const bloom=mix(this.contour.spread[bin],this.contour.spread[bin+1],cell-bin);
      const breath=.041*tone+.056*ripple+.047*open*focus;
      const axis=TAU*waves*x+.65*Math.sin(6*x+p*.61)-p;
      const crest=Math.sin(axis), lobe=Math.cos(axis);
      const swell=Math.sin(3.9*x+.7*Math.cos(8*x+p*.45)-.53*p);
      const sign=design.mirror?-1:1;
      // Let colours follow a long, open fold instead of forming isolated
      // islands where two oscillations happen to meet.
      const lean=.066*Math.sin(6.28*v+.35*phase)+.036*Math.sin(12.56*v-.27*phase);
      const lens=Math.exp(-6*(u-.51)**2);
      const ridgeX=.5+design.shift*1.92+.052*Math.sin(p*.65);
      // All surfaces meet a viewport edge. A height of 0 is just below the player.
      for(let row=0;row<rows;row++){
        const t=(row+.5)/rows, z=t*2-1;
        const arc=Math.sin(t*Math.PI);
        const twist=spin*.86+p*.54;
        const shear=Math.sin(t*6.2+twist+hold*.51);
        const flow=this.flow(v*2.25,t*1.63,phase*.195);
        this.current.sample(u,t);
        let tangentX=0,tangentY=0,sprayX=0,sprayY=0;
        let y=0, dx=0, wx=.006, wy=.028, scatterGain=1, shade=1, gather=0,splitRib=0;
        let pigment=.51+.31*Math.sin(spin*1.31-t*5.84+p*.85+.83*drift)+.095*fold+.12*flow;
        let coupling=.5+.37*arc+.21*t;
        switch(cut){
          case 'fan': {
            // Sweep out of the lower corner. Perspective space between the
            // curved filaments increases with distance from the fulcrum.
            const radius=.04+1.24*v;
            const angle=.035+1.54*t+.18*Math.sin(3*t+2*v+p*.43)
              +.086*Math.sin((5+profile)*Math.PI*t+cycle*.65+v*2)
              +.26*v*drift+.075*hold*arc;
            const radiusB=radius*(1+.078*Math.sin(5*t+cycle)+.061*ripple);
            dx=radiusB*Math.cos(angle)-v-.042+.055*flow;
            y=.01+.77*radiusB*Math.sin(angle)+.058*flow+.045*low*arc+.035*shear;
            wx=.005+.018*v;wy=.013+.039*v;
            pigment=.46+.3*Math.sin(5*t+2*v+p*.62)+.19*flow+.17*v;
            shade=.74+.51*arc;
            coupling=.18+.59*v;
            break;
          }
          case 'liquid': {
            // A perforated sheet. The two lips meet along the same tangent.
            const n=2.2+.27*profile;
            const coord=v*n+.088*Math.sin(6*v-p*.35)+design.shift;
            const dist=coord-Math.floor(coord)-.5;
            const hole=Math.sqrt(Math.max(0,1-(dist/(.32+.055*drift))**2));
            const half=z<0?-1:1;
            const f=Math.abs(z);
            const seam=.365+.51*(.5-v)+.082*swell+.042*fold+.029*flow;
            const space=(.112+.061*low+.038*fold+.042*hold*focus)*hole;
            const width=.196+.056*fold+.047*drift+.042*open;
            y=seam+half*(space+(width+.035*crest)*(f+.059*Math.sin(7*f))*(1-.39*hole));
            dx=.045*z*Math.sin(v*8+p*.44)+.048*shear+.013*hold*crest;
            shade=1.37-.28*f; scatterGain=.24;
            wx=.003+.003*f;wy=.011+.013*f;
            coupling=.22+.19*arc;
            pigment=.43+.32*Math.sin(7*f-1.25+.27*drift)+.6*Math.pow(f,7)+.52*Math.pow(1-f,8)+.091*flow;
            break;
          }
          case 'haze':
          case 'ripple':
          case 'iris': {
            // Centre in the space left by the live transport, including video.
            const iris=cut==='iris',haze=cut==='haze';
            const a=TAU*v,lag=this.echo(.033+t*.84);
            let angle=a,rx,ry;
            if(iris){
              angle+=.24*turn+.18*t*hold+.12*Math.sin(3*a+.37*turn)*t;
              const ray=.5+.5*Math.cos((38+6*profile)*a+3*t);
              // A note travels from the pupil to the rim. Keep a dense core
              // while the loose grains overtake it and settle independently.
              const pulse=this.echo(.024+.48*t);
              const surge=clamp(.92*pulse+.20*this.impact+.18*low);
              const sector=.78+.22*Math.cos(4*a-1.2*turn+3*t);
              const opening=.172+.075*hold+.03*low;
              const radius=1.45*Math.min(.47*usable,.438*this.width/this.height);
              const spread=surge*sector*(.22+.78*t);
              const r=opening+(.96-opening)*t+.046*ray*t*t+.146*spread+.038*hold*t;
              rx=r*radius*this.height/this.width;ry=r*radius;
              const tail=radius*(.38*spread+.088*clarity*t*t);
              sprayX=tail*Math.cos(angle)*this.height/this.width;
              sprayY=-tail*Math.sin(angle);
              wy=.005+.014*t*t+.035*spread;
              wx=wy*this.height/this.width;
              shade=(.79+.86*ray)*(.97+.32*Math.cos(12*t+travel));
              pigment=.48+.27*Math.sin(7*t-a*2)+.23*Math.cos(3*a+turn*.28);
            }else{
              const rings=haze?3:7+profile;
              const crestPhase=TAU*rings*t-travel*(haze?1.3:3.4);
              const r=.058+1.05*t+.155/rings*Math.sin(crestPhase)+.025*lag;
              const width=haze?1+.043*Math.sin(3*a-turn*.53+2*t):1;
              rx=(haze?.77:.68)*r*width;
              ry=(haze?.47:.432)*usable*r*width;
              wx=haze?.012+.012*t:.004+.004*t;
              wy=wx*usable*1.25;
              shade=(1-.68*Math.cos(crestPhase))*(.72+.51*arc);
              pigment=.46+.33*Math.sin(5*t-2*a+turn*.32)+.18*Math.cos(3*a+2*t);
            }
            // Continuous angular sampling avoids spokes between adjacent columns.
            const width=TAU/columns*(iris?.84:1.09);
            tangentX=-rx*Math.sin(angle)*width;
            tangentY=-ry*Math.cos(angle)*width;
            dx=.5+rx*Math.cos(angle)-v;
            y=(1-(topY+floorY)*.5+ry*Math.sin(angle))/view;
            gather=1;scatterGain=haze?.55:.24;
            coupling=0;
            break;
          }
          case 'spectral': {
            // Twin banks of vertical pigment with a tapering clear slit.
            const f=Math.abs(z);
            const partial=Math.sin((12+profile*4)*TAU*v+.77*drift+p*.5);
            const broad=.5+.5*Math.cos(9*v+p*.42+fold);
            const smear=.073+.128*broad+.105*low+.058*tone;
            const spine=.38+.102*drift+.091*crest+.045*partial;
            const gap=.013+.084*Math.pow(.5+.5*partial,2)+.056*focus*hold;
            y=spine+(z<0?-1:1)*(gap+smear*(f*f+.28*f))+.059*ripple;
            dx=.019*flow+.007*z;
            wx=.00095;wy=.021+.055*f;
            gather=.65;scatterGain=.25;
            pigment=.53+.32*partial+.17*z+.087*flow;
            shade=1.3-.65*f;
            coupling=.62;
            break;
          }
          case 'reed': {
            // Broad asymmetric banks joined by a curtain of gently bowed ribs.
            const left=Math.exp(-32*(x-.21)**2);
            const right=Math.exp(-33*(x-.81)**2);
            const wide=.068+.29*left+.23*right+.07*hill;
            const lower=-.054+.076*left+.156*hill-.06*right+.034*fold;
            const upper=.205+wide+.09*hill+.043*drift+.053*low+breath;
            const layer=t+.048*Math.sin(t*TAU*3.24+.74*fold+profile*.42);
            const curtain=ramp(.49+.53*Math.sin(t*5.3+v*6.1+.55*p)+.15*fold);
            const count=Math.max(24,Math.round(this.width/(13+profile*2)));
            const lane=(Math.floor(v*count)+.5)/count;
            const bend=.029*Math.sin(6.2*t+v*5+p*.52)+.026*shear;
            dx=(lane-v)*curtain+bend+.026*hold*arc*fold;
            y=mix(lower,upper,layer)+.035*flow+.055*shear*arc+.037*open*lobe+.024*ripple;
            wx=.001+.011*(1-curtain);
            wy=.021+.036*(1-curtain);
            scatterGain=.19+.92*(1-curtain);
            shade=1.18-.32*curtain;
            pigment=.46+.31*Math.sin(6.8*v-4.4*t+p*.83)+.15*flow+.09*fold;
            break;
          }
          case 'charcoal': {
            // Fibres accumulate along a wide crest, thinning at inflections.
            const mass=Math.pow(Math.abs(crest),.67);
            const width=.034+.162*mass+.057*low+.041*focus*hold;
            y=.399+.145*crest+.054*fold+width*z+.036*flow+.032*ripple;
            gather=.76;
            wx=.0015+.002*arc;
            wy=.033+.088*mass+.041*clarity;
            shade=1.26-.53*z*z;
            scatterGain=.42;
            pigment=.46+.28*drift+.12*flow+.14*z;
            break;
          }
          case 'ink': {
            // Pigment pinches to a filament between asymmetric plumes.
            const q=Math.sin(axis+.36*Math.sin(axis*1.4+p*.4));
            const neck=Math.pow(Math.abs(q),1.45);
            const radius=.018+neck*(.19+.077*low+.055*fold+breath)+.044*hold*focus;
            const line=.44+.078*swell+(.12+.036*hold)*q+.045*drift;
            y=line+radius*z*z*z+.024*arc*flow+.036*ripple*q;
            wx=.003+.012*z*z;
            wy=.009+neck*(.066+.06*clarity)+.044*z*z;
            dx=.052*z*neck*fold+.032*hold*focus*shear;
            shade=1.24-.51*z*z;
            pigment=.5+.31*crest+.17*z+.11*flow;
            scatterGain=.44+z*z;
            break;
          }
          case 'tide': {
            // Nested eccentric wave fronts with their origin below the canvas.
            const a=(v-.5)*(3.43+.13*profile);
            const rank=Math.floor(t*clusters);
            const inner=t*clusters-rank-.5;
            const r=.21+.78*((rank+.5+inner*.41)/clusters);
            const lag=this.echo(.03+.86*r);
            const angle=a+.15*Math.sin(2.7*r+p*.65)+.09*flow;
            const radius=r+.033*Math.sin(6*r-cycle)+.052*lag+.023*hold*crest;
            dx=ridgeX+radius*(.67+.06*low)*Math.sin(angle)-v;
            y=-.036+(.84+.02*fold)*radius*Math.cos(angle)+.015*drift+.05*focus*open;
            wx=.007+.009*r;wy=.02+.02*r;
            coupling=.12+.18*r;
            pigment=.52+.28*Math.sin(5*r+p*.56+angle)+.23*drift+.08*flow;
            shade=1.3-.36*r;
            break;
          }
          case 'lattice': {
            // A warped point screen. Each dot is a cluster of fine soft grains.
            const twist=1.9*v+2.85*t+p*.38;
            const stripe=Math.sin(t*5.6+3*v-p*.54);
            const depth=t+.067*Math.sin(TAU*2*t+axis*.5);
            y=.39+.65*(.5-v)+.11*drift+.47*(depth-.5)+.094*stripe+.046*fold*arc+breath;
            dx=.066*stripe+.038*z*Math.sin(axis*.6+p)+.054*hold*arc*Math.cos(twist);
            gather=.95;
            scatterGain=.19+.17*clarity;
            wx=.00105;wy=.0034;
            // The rows stay legible in the core and dissolve at the folds.
            shade=(.48+.72*arc)*(.85+.24*stripe);
            pigment=.5+.39*Math.sin(5*v-3*t+p*.77)+.08*shear;
            break;
          }
          case 'veil': {
            // Each sheet parts around an opening. The area of the gaps
            // follows sustained harmonics without inflating the whole form.
            const n=profile%2+2;
            const path=v*n+.135*Math.sin(p*.51+v*4)+design.shift;
            const a=Math.sin(Math.PI*path);
            const aperture=ramp((a*a-.24)/.67);
            const rim=(.139+.049*hold+.034*fold+.031*low)*Math.sqrt(aperture);
            const split=z<0?-1:1;
            const f=Math.abs(z);
            const span=.215+.067*drift+.045*crest+.04*open;
            y=.365+.49*(.5-v)+.053*Math.sin(7*x+p*.51)+.024*fold+
              split*(rim+span*(f+.11*Math.sin(5*f))*(1-.54*aperture))+.045*flow+breath;
            dx=.059*z*fold+.035*Math.sin(6*t+p*.49+v*3);
            wx=.005+.015*f;wy=.012+.043*f;coupling=.38+.16*f;
            shade=1.16-.34*f;
            pigment=.42+.37*Math.cos(5*f+drift)+.13*flow+.06*lobe;
            break;
          }
          case 'prism': {
            // Fluted vertical strokes. A delayed accent opens adjacent ribs.
            const rib=(Math.floor(v*ribs)+.5)/ribs;
            const envelope=.5+.5*Math.sin(rib*TAU*waves+p+.74*drift);
            const stretch=.074+.192*envelope+.078*low+.073*tone+.083*ripple;
            const lens=Math.sqrt(Math.max(0,1-z*z));
            splitRib=.097*lens/ribs;
            dx=(rib-v)+.005*hold*Math.sin(4*rib+p);
            y=.405+.14*crest+.062*drift+stretch*z+.025*flow+breath*.55;
            gather=.99;wx=(.062+.049*lens+.032*clarity)/ribs;wy=.017+.027*(1-arc);
            scatterGain=.082;
            shade=.41+.88*arc;
            pigment=.34+.11*fold+.28*arc+.14*flow;
            break;
          }
          case 'braid': {
            // Asymmetric ribbons fold through one another at different phases.
            const strand=Math.floor(t*3), s=t*3-strand;
            const a=TAU*(v*(.82+.09*profile)+.29*strand)+.44*p+.54*flow;
            const cross=Math.cos(a);
            const ribbon=s-.5+.11*Math.sin(7*s+drift);
            y=.39+.06*fold+(.228+.044*low+.056*hold*focus)*Math.sin(a)
              +(.13+.21*cross*cross+.055*clarity)*ribbon+.045*drift+breath;
            dx=.09*cross*ribbon+.046*shear+.043*hold*focus*cross;
            wx=.008;wy=.028+.014*cross;
            pigment=.48+.26*cross+.21*ribbon+.18*Math.sin(5*v+p);
            shade=1+.24*cross;
            break;
          }
          default: {
            const stripe=ramp(.5+.51*Math.sin(t*7.5+twist*.87+profile)+.24*fold);
            const depth=t+.063*Math.sin(t*TAU*(2.36+.19*profile)+.53*drift);
            y=.02+.14*hill+(.34+.28*hill)*depth+.064*fold+.076*drift+.044*shear*arc+breath;
            dx=design.curl*shear+.038*arc*fold+.022*flow+.057*hold*focus*shear+
              ((Math.floor(v*lanes)+.5)/lanes-v)*stripe;
            wx=.002+.014*(1-stripe);wy=.024+.042*(1-stripe);
            break;
          }
        }
        // The melody changes where the cloth opens. A transient travels through
        // it with a distance-dependent delay and leaves a wake of loose grains.
        const roll=Math.sin(v*6.3-travel+1.75*z);
        const plume=(.5+.5*roll)*(.24+.48*ripple+.31*clarity);
        const wake=(cut==="arch"||cut==="ink")?this.echo(.034+.84*Math.abs(v-this.pitch)):0;
        switch(cut){
          case 'arch': y+=.092*roll*arc+.13*wake*focus;dx+=.059*plume;break;
          case 'ink': y+=focus*(.13*hold+.11*wake)*arc;wy+=.079*focus*plume;break;
          case 'tide': dx+=.08*roll*t; y+=.10*plume*t;break;
          case 'lattice': dx+=.084*roll*arc;y+=.075*z*plume+.073*ripple*arc;break;
          case 'veil': y+=z*(.075*plume+.075*hold*focus);dx+=.058*roll*z;break;
          case 'prism': y+=z*(.135*ripple+.093*plume);wy+=.023*plume;break;
          case 'braid': dx+=.09*z*roll;y+=.087*arc*roll;wx+=.049*plume*arc;break;
          case 'fan': dx+=.096*roll*v; y+=.13*plume*v;break;
          case 'reed': y+=.067*roll*arc+.089*ripple;wx+=.055*plume*arc;wy+=.097*plume*arc;break;
          case 'liquid': dx+=.064*z*roll;y+=.048*z*(hold+plume);break;
          case 'spectral': y+=.145*z*this.echo(.04+.72*(1-v))-.073*plume;break;
          case 'charcoal': y-=.12*plume*(1-t);wy+=.056*plume;break;
        }
        const grainMotion=lift*(.22+.78*arc);
        const strength=.55+.45*arc;
        const local=grainMotion*(round ? 0 : radial ? .23 : .48)*(.025*flow+.039*ripple*shear+.035*this.kick*drift+.033*open*fold);
        const shape=round ? y : y>.66 ? .66+.125*Math.tanh((y-.66)/.125) : y;
        const rising=this.gathering||0;
        const original=1-view*mix(shape+local,.08+.25*t+.043*drift+breath,rising)+lift*this.current.dy*(round?0:.26);
        const focusAmount=this.focusAmount*(1-rising)*lift;

        let center=round ? original : mix(original,topY+usable*((cut==='tide'?.99:.925)-.965*(shape+local)-.04*lens)+lift*this.current.dy*.21,focusAmount);
        const band=(round?.38:1)*focusAmount*lens*(.25+.75*arc);
        let slide=lift*(1-rising)*(sign*dx+(radial?0:(u-.5)*.102)+this.current.dx*(round?0:splitRib ? .064 : .39));
        const softness=bloom*strength;
        const windX=wx+.026*change+scatterGain*(.004*clarity+.006*softness);
        const windY=wy+.055*change+scatterGain*(.014*clarity+.021*softness);
        // Carry colour, depth and transparency through the transition.
        const index=3*(col*rows+row);
        const adapt=this.transition<1?1-Math.exp(-dt*(1.5+10*this.transition)):1;
        const ink=this.surface[index]=mix(this.surface[index],pigment,adapt);
        const opacity=Math.min(.95,exposure*shade*1.18)*(1-.25*change)*(.82+.18*edge)*(.32+.68*ramp(Math.min(t,1-t)*8));
        const responseSize=this.surface[index+1]=mix(this.surface[index+1],coupling*view*(round?0:cut==="ink"?.18:.055),adapt);
        const density=this.surface[index+2]=mix(this.surface[index+2],opacity,adapt);
        const driftRadius=scatterGain*(.007+.016*softness+.007*this.intensity+.005*clarity);
        const ribbon=.085+.79*t+lean;
        let pigmentPath=round ? .68*t+.32*ink:mix(ribbon,ink,.17*(1-rising));
        if(this.transition<1){
          // Stagger neighbouring strands and ease both ends of their path.
          const q=clamp((this.transition-.11*u-.08*t)/.81);
          const ease=q*q*q*(10+q*(6*q-15));
          center=mix(this.origin[index],center,ease);
          slide=mix(this.origin[index+1],slide,ease);
          pigmentPath=mix(this.origin[index+2],pigmentPath,ease);
        }
        this.paths[index]=center;
        this.paths[index+1]=slide;
        this.paths[index+2]=pigmentPath;
        const depthLag=.69*(1-t)+.06;
        const knot=mesh ? lift*ramp(this.transition*1.6)*(.88-.34*plume) : 0;
        const halo=lift*view*(mesh?.074+.065*(1-arc)+.034*softness+.04*plume:round?.014+.024*t*t:.026+.052*plume+.02*(1-arc));
        if(gpu){
          const data=gpu.cells, k=index*8;
          data[k]=u;data[k+1]=center;data[k+2]=slide;data[k+3]=.32*wy*flow;
          data[k+4]=windX;data[k+5]=windY;data[k+6]=gather;data[k+7]=splitRib;
          data[k+8]=halo;data[k+9]=driftRadius;data[k+10]=wx;data[k+11]=1-.48*band;
          data[k+12]=(1+.34*band)*density;data[k+13]=responseSize;data[k+14]=depthLag;data[k+15]=arc;
          data[k+16]=bank;data[k+17]=coverage?pigmentPath:.78*pigmentPath+.22*ink;
          data[k+18]=knot;data[k+19]=lean;
          data[k+20]=sign*tangentX;data[k+21]=tangentY;data[k+22]=sign*sprayX;data[k+23]=sprayY;
          continue;
        }
        for(let j=0;j<perCell;j++,i+=8){
          const home=grains[i+4], scatter=grains[i+5];
          const direction=grains[i+6], weight=grains[i+7];
          const id=i>>>3, a=id&1023, b=(weight*1023)|0;
          const walk=driftRadius*(.32+1.22*weight*weight);
          const driftX=walk*(airX[a]+direction*airY[b]);
          const driftY=walk*(airY[a]+scatter*airX[b]);
          // A stable distribution gives every mesh grain a distinct diffusion radius.
          const fog=halo*weight*weight*weight*weight;
          let targetX=home+slide+fog*sizeX*(.29*direction+.17*airX[b])+lift*((u-home)*gather+(weight>.5?splitRib:-splitRib)+direction*windX+scatter*wx*.54)+sizeX*driftX;
          let feather=1;
          if(flutes){
            // Spread the hard twin edges into a continuous tapered flute.
            const fringe=(.16*scatter+.09*(weight-.5))*(.55+.45*arc);
            targetX+=lift*(1-rising)*fringe/ribs;
            const distance=(weight>.5?1:-1)*splitRib*ribs+fringe+
              (direction*windX+scatter*wx*.54)*ribs;
            feather=1-lift*(.065+.73*ramp((Math.abs(distance)-.115)/.24)+.11*(1-arc));

          }
          let moving=center+(1-.48*band)*(fog*(scatter+.28*airY[a])+lift*(windY*scatter+direction*.32*wy*flow)+sizeY*driftY);
          if(j<this.coreCount&&knot>0){
            targetX=mix(targetX,u+slide+this.coreX[j],knot);
            moving=mix(moving,center+this.coreY[j],knot);
          }
          if(round){
            const offset=(weight-.5)*lift;
            targetX+=sign*tangentX*offset;
            moving+=tangentY*offset;
            if(cut==='iris'){
              const flight=weight*weight*weight*lift*(1-rising);
              targetX+=sign*sprayX*flight;
              moving+=sprayY*flight;
            }
          }
          const depth=sandDepth[id];
          const bed=bank-bedHeight*depth;
          targetX=mix(targetX,home,quiet);
          const targetY=moving+(bed-moving)*quiet;
          const offsetX = grains[i] - targetX;
          const offsetY = grains[i + 1] - targetY;
          const stepX = (grains[i + 2] + response * offsetX) * dt;
          const stepY = (grains[i + 3] + response * offsetY) * dt;
          grains[i] = targetX + (offsetX + stepX) * damping;
          grains[i + 1] = targetY + (offsetY + stepY) * damping;
          grains[i + 2] = (grains[i + 2] - response * stepX) * damping;
          grains[i + 3] = (grains[i + 3] - response * stepY) * damping;
          const fx=grains[i]*w, px=fx|0;
          if(fx<0 || px>=w-1)continue;
          const sub=fx-px;
          const dy=(mix(lead[px],lead[px+1],sub)+mix(drag[px],drag[px+1],sub)*(depthLag+.19*weight))*responseSize;
          const fy=mix(grains[i+1]-dy,bed,settled)*h, py=fy|0;
          if(fy<0 || py>=h-1)continue;
          const pixel = 4 * (px + py * w);
          // The deposited sand is dense at the base and fades to white above.
          const edgeFade=1-ramp(depth);
          const alpha=Math.min(1,(1+.34*band)*feather*density*(mesh ? .98-.25*weight : .71+.29*weight)*(1-quiet*(1-.36*edgeFade)));
          if(alpha<=.0001)continue;
          if(coverage){
            const strand=pigmentPath+.053*direction+.048*scatter;
            const rank=mix(strand,.12+.75*depth+lean+.04*scatter,quiet);
            coverage.add(pixel,rank,alpha,fx-px,fy-py);
            continue;
          }
          const color = this.inks[(clamp(.78*pigmentPath+.22*ink+.054*direction) * 47) | 0];
          dust(pixels,pixel,w,color,alpha,fx-px,fy-py,this.coverage.print,0);
        }
      }
    }
    const palette=this.focusAmount && !this.dark ? this.palette.map(c=>{
      const l=.27*c[0]+.6*c[1]+.13*c[2];
      return c.map(v=>Math.max(0,mix(v,l*(1-.15*(l/218)**2)+(v-l)*1.23,this.focusAmount)));
    }):this.palette;
    if(gpu){
      gpu.draw(this,dt,response,damping,sizeX,sizeY,quiet,settled,bedHeight,ribs,design.mirror?-1:1,this.gathering||0,
        (1-settled)*Math.min(.85,this.soft+this.focusAmount*Math.min(.73,.42+.00016*w)*lift),palette);
      return;
    }
    if(coverage)coverage.paint(pixels,palette,this.weights);
    this.coverage.print.show(pixels,this.overlay,this.screen,this.dark);
    if(settled>0){
      const paper=this.dark?0:255;
      for(let n=0;n<pixels.length;n+=4){
        pixels[n]=mix(pixels[n],paper,.90*settled);
        pixels[n+1]=mix(pixels[n+1],paper,.90*settled);
        pixels[n+2]=mix(pixels[n+2],paper,.90*settled);
      }
    }
    this.ctx.putImageData(frame, 0, 0);
    this.wash.paint(this.ctx,frame,cut,(1-settled)*Math.min(.85,this.soft+this.focusAmount*Math.min(.73,.42+.00016*w)*lift),this.dark);
  }
}

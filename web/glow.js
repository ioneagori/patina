// The background follows the original histogram. Black remains a particle ink.
export function backgroundInk(colors) {
  let best=-1, share=-1;
  for(let i=0;i<colors.length;i++){
    const rgb=parseInt(colors[i].slice(1),16);
    const r=rgb>>16,g=rgb>>8&255,b=rgb&255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b);
    if(max<=20 || (max<=38 && max-min<=13))continue;
    const area=colors.weights?.[i]??1;
    if(area>share){best=i;share=area;}
  }
  return best<0?'#87909c':colors[best];
}

export class CoverGlow {
  constructor(element){
    this.layers=Array.from(element.children);
    this.level=[0,0,0];
    this.height=[0,0,0];
    this.reduce=matchMedia('(prefers-reduced-motion: reduce)');
  }
  draw(now,audio){
    const dt=Math.min(.1,(now-(this.last??now-16))*.001);
    this.last=now;
    const clamp=x=>Math.max(0,Math.min(1,x));
    let power=0;
    for(const sample of audio.trace)power+=sample*sample;
    const wave=clamp(2.3*Math.sqrt(power/audio.trace.length));
    const base=.24*audio.level+.39*audio.pressure+.22*wave+.15*audio.sustain;
    const drive=[base+.23*audio.bass+.1*audio.beat,
      base*.68+.4*audio.mid+.24*audio.accents[1],
      base*.75+.43*audio.bass+.24*audio.accents[0]];
    for(let i=0;i<3;i++){
      const target=this.reduce.matches ? .32:clamp(drive[i]);
      const rate=target>this.level[i] ? .105+i*.045:.46+i*.09;
      this.level[i]+=(target-this.level[i])*(1-Math.exp(-dt/rate));
      this.height[i]+=(this.level[i]-this.height[i])*(1-Math.exp(-dt/.105));
      const extent=(i===0 ? .39:.43)+this.height[i]*(i===0 ? .51:.56);
      this.layers[i].style.transform='scaleY('+extent.toFixed(4)+')';
    }
  }
}

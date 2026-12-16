// Downsample a short slice of the waveform, then lock the start to the best
// matching phase. An unchanged sustained tone should hold, not flicker.
export class WaveDriver {
  constructor(rate) {
    this.stride=Math.max(1,Math.min(12, Math.round(rate/6000)));
    this.points=new Float32Array(Math.floor(2048/this.stride));
    this.reference=new Float32Array(64);
    this.mean=new Float32Array(3);
    this.fast=new Float32Array(3);
    this.last=0;
    this.avg=.03;
  }

  read(samples,rms,gate,dt,f,line) {
    const {stride,points,reference}=this;
    const smooth=(ms)=>1-Math.exp(-dt/ms);
    const wave=f.trace;
    const active=gate>.01 && rms>0;
    const gain=active?1/(2.15*rms):0;
    let index=0;
    if(line===undefined){
    for(let k=0;k<points.length;k++){
      let v=0;
      for(let j=0;j<stride;j++)v+=samples[k*stride+j];
      points[k]=v*gain/stride;
    }
    let best=-Infinity;
    if(active){
      for(let i=0;i<=points.length-64;i++){
        let score=0, power=.02;
        for(let j=0;j<64;j+=2){
          const v=points[i+j];
          score+=v*reference[j];
          power+=v*v;
        }
        score=score/Math.sqrt(power)+.085*(points[i+2]-points[i])-.032*Math.abs(points[i])+.02*i/points.length;
        if(score>best){best=score;index=i;}
      }
    }
    }
    const blend=smooth(61);
    for(let j=0;j<64;j++){
      const y=line===undefined?Math.tanh(points[index+j]):active && line.length===64?(line.charCodeAt(j)-128)/127:0;
      reference[j]=y;
      wave[j]+=(y*f.level-wave[j])*blend;
    }
    this.avg+=(rms-this.avg)*smooth(rms>this.avg?610:1200);
    const relative=Math.max(0,Math.min(1,(rms/(this.avg+.00006)-.5)*.85))*gate;
    f.pressure+=(relative-f.pressure)*smooth(relative>f.pressure?22:125);
    // Changes in each band have their own reference, so a soft passage can
    // still articulate a new note without normalizing silence into movement.
    for(let k=0;k<3;k++){
      const raw=k===0?f.bass:k===1?f.mid:f.high;
      this.mean[k]+=(raw-this.mean[k])*smooth(760);
      this.fast[k]+=(raw-this.fast[k])*smooth(raw>this.fast[k]?21:102);
      const contrast=(this.fast[k]-this.mean[k])/(.045+.23*this.mean[k]);
      f.accents[k]=Math.tanh(contrast)*gate;
    }
  }
}

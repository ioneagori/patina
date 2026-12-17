// Estimate a pulse from recurring spectral attacks. Use elapsed time, not frames:
// native audio packets and animation frames run at different rates.
export class Rhythm {
  constructor(){this.reset()}
  reset(){
    this.events=[];this.last=-Infinity;this.lastFit=0;this.bpm=0;
    this.mean=0;this.dev=0;this.envelope=0;this.phase=0;this.confidence=0;
  }
  fit(){
    const e=this.events;
    if(e.length<4)return;
    const scores=new Float32Array(191);
    for(let i=1;i<e.length;i++)for(let j=i-1;j>=0;j--){
      const gap=e[i].time-e[j].time;
      if(gap>3500)break;
      const weight=Math.sqrt(e[i].strength*e[j].strength)*Math.exp((e[i].time-this.last)/6000);
      for(let beats=1;beats<=6;beats++){
        const center=60000*beats/gap;
        if(center<55||center>196)continue;
        const width=Math.max(2,center*.025/Math.sqrt(beats));
        for(let k=Math.max(60,Math.floor(center-3*width));k<=Math.min(190,center+3*width);k++)
          scores[k]+=weight*Math.exp(-.5*((k-center)/width)**2)/Math.sqrt(beats);
      }
    }
    let best=0,peak=0;
    for(let k=60;k<=190;k++){
      const continuity=this.bpm?1+.12*Math.exp(-.5*((this.bpm-k)/5)**2):1;
      const score=scores[k]*continuity;
      if(score>peak){peak=score;best=k}
    }
    if(peak<.7)return;
    const consistent=e.filter(t=>{
      const offset=(this.last-t.time)*best/60000;
      return Math.abs(offset-Math.round(offset))<.12;
    }).length/e.length;
    if(consistent<.43)return;
    this.confidence=consistent;
    this.bpm=!this.bpm||Math.abs(best-this.bpm)>10?best:this.bpm+.27*(best-this.bpm);
  }
  read(now,dt,flux,level,f){
    const baseline=this.mean;
    const strength=Math.max(0,flux-baseline-1.1*this.dev);
    this.mean+=(flux-this.mean)*(1-Math.exp(-dt/470));
    this.dev+=(Math.abs(flux-baseline)-this.dev)*(1-Math.exp(-dt/560));
    if(now-this.last>2600&&this.events.length)this.reset();
    this.envelope*=Math.exp(-dt/135);
    this.phase=(this.phase+dt*this.bpm/60000)%1;
    if(level>.06&&strength>.044&&now-this.last>=175){
      const weight=Math.min(1,.24+strength*1.8);
      this.envelope=Math.max(this.envelope,weight);
      this.events.push({time:now,strength:weight});
      while(this.events[0].time<now-9000)this.events.shift();
      this.last=now;
      if(now-this.lastFit>260){this.fit();this.lastFit=now}
      if(!this.bpm||this.phase<.19||this.phase>.81)this.phase=0;
    }
    f.tempo=this.bpm;
    f.beat=this.envelope;
    f.pulse=level*this.confidence*(.5+.5*Math.cos(2*Math.PI*this.phase))*Math.exp(-Math.max(0,now-this.last-800)/440);
  }
}

// Only count time while playback is expected. A user pause or an autoplay
// refusal must never consume the next track.
export class PlaybackWatch {
  constructor(){this.stop()}
  arm(now){this.since=now;this.position=null;this.started=false}
  stop(){this.since=null;this.position=null;this.started=false}
  tick(now,state,position,visible=true){
    if(state===0){this.stop();return false}
    if(state===1&&this.since===null)this.arm(now);
    if(this.since===null)return false;
    if(!visible){this.since=now;return false}
    if(state===2&&this.started){this.stop();return false}
    if(state===1){
      this.started=true;
      if(Number.isFinite(position)&&(this.position===null||Math.abs(position-this.position)>.04)){
        this.position=position;
        this.since=now;
      }
    }
    return now-this.since>=(this.started?12000:10000);
  }
}

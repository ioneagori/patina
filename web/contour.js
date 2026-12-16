// Use the same signed samples as the Live audio display. A bounded spatial
// filter keeps the large field legible when the monitor shows fine overtones.
const N=64;
const index=i=>Math.min(N-1,Math.max(0,i));
const array=()=>new Float32Array(N);

export class Contour {
  constructor(){
    this.curve=array();
    this.front=array();
    this.velocity=array();
    this.trail=array();
    this.gain=1;
    this.spread=array();
  }

  resize(width){
    this.lead=new Float32Array(width);
    this.drag=new Float32Array(width);
  }

  update(audio,dt,amount){
    const trace=audio.measured ? audio.trace : audio.guide;
    const {curve,front,velocity,trail,lead,drag}=this;
    let mean=0;
    for(let i=0;i<N;i++){
      let v=0;
      if(trace){
        v=.25*trace[i];
        for(let j=1;j<=4;j++){
          const k=j===1 ? .205:j===2 ? .114:j===3 ? .044:.012;
          v+=k*(trace[index(i-j)]+trace[index(i+j)]);
        }
      }
      curve[i]=v;
      mean+=v/N;
    }
    let power=0;
    for(let i=0;i<N;i++){
      curve[i]-=mean;
      power+=curve[i]*curve[i]/N;
    }
    // Gentle gain compensation, with a floor to keep rests quiet.
    const gain=audio.guide?2.8:Math.min(5.6,.64/(.062+Math.sqrt(power)));
    this.gain+=(gain-this.gain)*(1-Math.exp(-dt/(gain>this.gain ? .36:.10)));
    // Exact solution for an underdamped spring. Each horizontal sample
    // has its own velocity, and deeper grains follow with a short delay.
    const omega=21, decay=.974*omega, freq=Math.sqrt(omega*omega-decay*decay);
    const e=Math.exp(-decay*dt), c=Math.cos(freq*dt), s=Math.sin(freq*dt)/freq;
    const lag=1-Math.exp(-dt/.158);
    for(let i=0;i<N;i++){
      const goal=amount*Math.tanh(curve[i]*this.gain);
      const error=front[i]-goal;
      const v=velocity[i];
      front[i]=goal+e*((c+decay*s)*error+s*v);
      velocity[i]=e*((c-decay*s)*v-s*omega*omega*error);
      trail[i]+=(front[i]-trail[i])*lag;
      const opening=Math.tanh(13*Math.abs(front[i]-trail[i])+.32*Math.abs(velocity[i]));
      this.spread[i]+=(opening-this.spread[i])*(1-Math.exp(-dt/(opening>this.spread[i] ? .115:.36)));
    }
    // Resolve at screen x after the grains have drifted, so even a mirrored
    // composition follows the left and right sides of the monitor correctly.
    for(let x=0;x<lead.length;x++){
      const p=x*63/lead.length, i=Math.floor(p), t=p-i;
      // Cubic B-spline interpolation also keeps the slope continuous at knots.
      const u=1-t, a=u*u*u/6, b=(4-6*t*t+3*t*t*t)/6, d=t*t*t/6, c=1-a-b-d;
      const left=index(i-1), right=index(i+2);
      lead[x]=a*front[left]+b*front[i]+c*front[i+1]+d*front[right];
      drag[x]=a*trail[left]+b*trail[i]+c*trail[i+1]+d*trail[right]-lead[x];
    }
  }
}
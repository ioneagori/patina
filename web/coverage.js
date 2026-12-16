// Accumulate subpixel overlaps separately from the deposited colour.
class Overprint {
  constructor(n) {
    this.alpha=new Float32Array(n);
    this.cross=new Float32Array(n);
    this.extra=new Float32Array(n);
    this.indices=new Uint32Array(n);

    this.size=0;
  }
  reset(){
    this.alpha.fill(0);this.cross.fill(0);this.size=0;
  }
  deposit(p,a,duplicate){
    const before=this.alpha[p];
    this.alpha[p]=before+(1-before)*a;
    const overlap=before*a+duplicate*a;
    if(overlap<=.00005)return;
    if(!this.cross[p])this.indices[this.size++]=p;
    this.cross[p]+=overlap;
  }
  show(dst,amount,screen,dark) {
    const src=dst;
    if(!amount)return;
    for(let i=0;i<this.size;i++){
      const p=this.indices[i],a=this.alpha[p];
      const luma=(src[4*p]*.27+src[4*p+1]*.6+src[4*p+2]*.13);
      const light=dark?Math.min(1,luma/(255*a)):Math.max(0,1-(255-luma)/(255*a));
      const m=this.cross[p],weight=amount*(m/(m+.075))*(.49+.51*Math.min(1,light*2.3));
      if(screen){
        // Screen using a tint of the overlapping pigment, easing off near paper white.
        const gain=amount*m/(m+.055)*(1-.55*light*light);
        for(let c=4*p;c<4*p+3;c++){
          const pigment=dark?Math.min(1,src[c]/(255*a)):Math.max(0,1-(255-src[c])/(255*a));
          const tint=.36+.64*pigment;
          dst[c]=src[c]+gain*(dark?Math.max(0,255*a-src[c]):255-src[c])*tint;
        }
        continue;
      }
      // Overlay the deposited pigment before mixing it with the white paper.
      // Recover the colour at a fractional edge from its coverage.
      for(let c=4*p;c<4*p+3;c++){
        const base=dark?Math.min(1,src[c]/(255*a)):Math.max(0,1-(255-src[c])/(255*a));
        const ink=base<.5?2*base*base:1-2*(1-base)*(1-base);
        const tone=dark?base+.65*(ink-base):ink>base?base+.55*(ink-base):ink;
        const opacity=a+(1-a)*Math.min(1,2.6*a);
        dst[c]=src[c]+weight*(255*(dark?opacity*tone:1-opacity*(1-tone))-src[c]);
      }
    }
  }
}
// Distribute pigment by deposited opacity, separately above and under the
// transport. Each occupied pixel contributes once after its grains overlap.
const STEPS=4096;
export class Coverage {
  constructor(){
    this.ramp=Array.from({length:RAMP},()=>new Float32Array(3));
    this.mass=new Float64Array(RAMP);
    this.count=new Float64Array(STEPS*2);
    this.offset=new Float64Array(STEPS*2);
    this.size=0;
  }
  resize(n,width){
    this.width=width;this.print=new Overprint(n);
    this.fraction=new Uint16Array(n);
    this.rank=new Uint16Array(n);
    this.alpha=new Float32Array(n);
    this.used=new Uint32Array(n);
    this.size=0;
  }
  begin(boundary=Infinity){
    this.boundary=Math.round(boundary)*this.width;
    this.count.fill(0);this.print.reset();
    this.size=0;
  }
  add(pixel,tone,a,x,y){
    const p=pixel>>>2,old=this.alpha[p];
    if(old===0){this.used[this.size++]=p;this.print.extra[p]=0;}
    else {this.count[this.rank[p]]-=old;this.print.extra[p]+=old*a;}
    const k=((Math.max(0,Math.min(.999999,(tone+.19)/1.38))*STEPS)|0)+(p>=this.boundary?STEPS:0);
    this.rank[p]=k;
    this.fraction[p]=((x*255)<<8)|(y*255);
    this.alpha[p]=old+(1-old)*a;
    this.count[k]+=this.alpha[p];
  }
  makeRamp(colors,weights){
    // Convolve the palette, never the pixels. Reflected ends keep even the
    // smallest accent in proportion as it flows into neighbouring colours.
    const ramp=this.ramp, mass=this.mass;
    mass.fill(0);
    const last=colors.length-1;
    for(let i=0;i<RAMP;i++)ramp[i].set(colors[0]);
    let edge=0;
    for(let band=0;band<last;band++){
      edge+=weights[band];
      const c=colors[band],d=colors[band+1];
      const dr=d[0]-c[0],dg=d[1]-c[1],db=d[2]-c[2];
      for(let i=0;i<RAMP;i++){
        const q=across((i+.5)/RAMP,edge);
        const ink=ramp[i];
        ink[0]+=dr*q;ink[1]+=dg*q;ink[2]+=db*q;
      }
    }
  }
  paint(pixels,colors,weights){
    const scale=[0,0];
    for(let row=0;row<2;row++){
      let total=0;
      for(let k=row*STEPS;k<(row+1)*STEPS;k++){
        this.offset[k]=total;
        total+=this.count[k];
      }
      if(total)scale[row]=RAMP/total;
    }
    this.makeRamp(colors,weights);
    const {ramp,mass}=this,last=colors.length-1;
    for(let j=0;j<this.size;j++){
      const p=this.used[j],a=this.alpha[p],k=this.rank[p];
      this.alpha[p]=0;
      const row=k>=STEPS?1:0;
      const index=Math.min(RAMP-1,((this.offset[k]+a*.5)*scale[row])|0);
      this.offset[k]+=a;
      if(!row)mass[index]+=a;
      const pos=this.fraction[p];
      dust(pixels,4*p,this.width,ramp[index],a,(pos>>8)/255,(pos&255)/255,this.print,this.print.extra[p]);
    }
    // Measure the mixed contributions above the transport.
    this.shares=weights.map(()=>0);
    for(let i=0;i<RAMP;i++){
      if(!mass[i])continue;
      let rest=1,stop=0;
      for(let j=0;j<last;j++){
        stop+=weights[j];
        const q=across((i+.5)/RAMP,stop);
        this.shares[j]+=mass[i]*(rest-q);
        rest=q;
      }
      this.shares[last]+=mass[i]*rest;
    }
  }
}
const RAMP=1024;
function softEdge(distance){
  const t=Math.max(0,Math.min(1,.5+distance/.34));
  return t*t*(3-2*t);
}
function across(x,edge){
  return softEdge(x-edge)+softEdge(-x-edge)-softEdge(x-2+edge);
}
// Integrate a tiny circular grain over the pixel grid once per subpixel phase.
// The pigment is solid at the centre. Only the outside of the disc tapers.
// Equal opacity integrals keep a moving grain from pulsing at pixel boundaries.
const PHASES=32, STRIDE=PHASES+1;
function footprint(radius,edge){
const cells=new Float32Array(9*STRIDE*STRIDE);
for(let v=0;v<=PHASES;v++)for(let u=0;u<=PHASES;u++){
  const start=9*(v*STRIDE+u);
  let total=0;
  for(let k=0;k<9;k++){
    const dx=k%3-1-u/PHASES,dy=(k/3|0)-1-v/PHASES;
    let sum=0;
    for(let sy=0;sy<8;sy++)for(let sx=0;sx<8;sx++){
      const x=dx+(sx+.5)/8,y=dy+(sy+.5)/8;
      const t=Math.max(0,Math.min(1,(radius-Math.sqrt(x*x+y*y))/edge));
      sum+=t*t*(3-2*t);
    }
    cells[start+k]=sum;
    total+=sum;
  }
  for(let k=0;k<9;k++)cells[start+k]*=1.23/total;
}

return cells;
}
const normal=footprint(.8,.36), feather=footprint(1.11,.88);
let cells=normal;
export function grainShape(soft){
  const next=soft?feather:normal;
  if(next!==cells){cells=next;cachedWidth=0;}
}

// Cache byte offsets per resolution; the hot path only visits covered pixels.
const weights=new Float32Array(cells.length);
const offsets=new Int32Array(cells.length);
const counts=new Uint8Array(STRIDE*STRIDE);
let cachedWidth=0;
function prepare(w){
  cachedWidth=w;
  for(let phase=0;phase<counts.length;phase++){
    const start=9*phase;
    let count=0;
    for(let k=0;k<9;k++){
      const a=cells[start+k];
      if(a<.001)continue;
      offsets[start+count]=4*(((k/3|0)-1)*w+k%3-1);
      weights[start+count++]=a;
    }
    counts[phase]=count;
  }
}

export function dust(buf,p,w,color,alpha,x,y,print,duplicate){
  // Centre the footprint on the nearest pixel. Clip only edge grains.
  const right=x>=.5?1:0, down=y>=.5?1:0;
  const u=((x-right+.5)*PHASES+.5)|0, v=((y-down+.5)*PHASES+.5)|0;
  const start=(v*STRIDE+u)*9;
  const red=color[0],green=color[1],blue=color[2];
  const centre=(p>>>2)+right+w*down;
  const col=centre%w;
  if(col>0&&col<w-1&&centre>=w&&centre<buf.length/4-w){
    if(cachedWidth!==w)prepare(w);
    const stop=start+counts[v*STRIDE+u];
    for(let k=start;k<stop;k++){
      const q=(centre<<2)+offsets[k], a=weights[k]*alpha;
      if(print)print.deposit(q>>>2,a,duplicate);buf[q]+=(red-buf[q])*a;
      buf[q+1]+=(green-buf[q+1])*a;
      buf[q+2]+=(blue-buf[q+2])*a;
    }
    return;
  }
  const left=col===0?1:0, end=col===w-1?2:3;
  for(let j=0;j<3;j++){
    const row=centre+(j-1)*w;
    if(row<0||row>=buf.length/4)continue;
    const offset=start+3*j;
    for(let i=left;i<end;i++){
      const a=alpha*cells[offset+i];
      if(a<.001)continue;
      const q=(row+i-1)*4;
      if(print)print.deposit(q>>>2,a,duplicate);buf[q]+=(red-buf[q])*a;
      buf[q+1]+=(green-buf[q+1])*a;
      buf[q+2]+=(blue-buf[q+2])*a;
    }
  }
}

// A low-resolution density layer derived from the actual particle deposits.
// Two separable passes blend nearby pigments without blurring the UI.
export class Wash {
  resize(width,height){
    if(typeof document==='undefined')return;
    this.side=Math.max(3,Math.ceil(Math.min(width,height)/135));
    this.layer=document.createElement('canvas');
    const w=this.layer.width=Math.ceil(width/this.side),h=this.layer.height=Math.ceil(height/this.side);
    this.ctx=this.layer.getContext('2d');
    this.image=this.ctx.createImageData(w,h);
    this.sum=new Float32Array(w*h*3);
    this.tmp=new Float32Array(w*h*3);
  }
  paint(ctx,frame,cut,opacity,dark=false){
    const paper=dark?0:255,sign=dark?1:-1;
    if(!this.layer||opacity<.003)return;
    const {side,layer,sum,tmp,image}=this;
    const w=layer.width,h=layer.height;
    const {data,width,height}=frame;
    sum.fill(0);
    for(let y=0;y<height;y++){
      let i=y*width*4;
      const row=Math.floor(y/side)*w;
      for(let x=0;x<width;x++,i+=4){
        if(data[i]===paper&&data[i+1]===paper&&data[i+2]===paper)continue;
        const k=(row+Math.floor(x/side))*3;
        sum[k]+=sign*(data[i]-paper);sum[k+1]+=sign*(data[i+1]-paper);sum[k+2]+=sign*(data[i+2]-paper);
      }
    }
    const passes=cut==='haze'?9:5;
    for(let n=0;n<passes;n++){
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=3*(y*w+x),l=x?i-3:i,r=x<w-1?i+3:i;
        for(let k=0;k<3;k++)tmp[i+k]=(sum[l+k]+sum[i+k]*2+sum[r+k])*.25;
      }
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=3*(y*w+x),l=y?i-w*3:i,r=y<h-1?i+w*3:i;
        for(let k=0;k<3;k++)sum[i+k]=(tmp[l+k]+tmp[i+k]*2+tmp[r+k])*.25;
      }
    }
    const density=cut==='haze'?2.4:3.8;
    for(let i=0,j=0;i<sum.length;i+=3,j+=4){
      const k=density/(side*side);
      const max=Math.max(sum[i],sum[i+1],sum[i+2])*k;
      const x=(i/3%w)/w;const factor=k*(.31+.69*Math.exp(-9*(x-.52)**2))/(1+.005*max);
      image.data[j]=paper+sign*sum[i]*factor;
      image.data[j+1]=paper+sign*sum[i+1]*factor;
      image.data[j+2]=paper+sign*sum[i+2]*factor;
      image.data[j+3]=255;
    }
    this.ctx.putImageData(image,0,0);
    ctx.save();
    ctx.globalAlpha=opacity;ctx.globalCompositeOperation=dark?'screen':'multiply';
    ctx.imageSmoothingEnabled=true;
    // Each sample covers one full cell. Let the canvas clip the final partial cell.
    ctx.drawImage(layer,0,0,w*side,h*side);
    ctx.restore();
  }
}

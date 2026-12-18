// The CPU evaluates each local patch once. The GPU keeps the position and
// velocity of every grain between frames, with no synchronous readback.
const move=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location=0) in vec4 motion;
layout(location=1) in vec4 grain;
layout(location=2) in float depth;
uniform sampler2D field,signalMap,inks;
uniform int perCell;
uniform vec4 spring,scale,mode,style;
uniform vec3 state;
out vec4 nextMotion;
out vec4 pigment;
vec4 param(int cell,int offset){
 return texelFetch(field,ivec2((cell%128)*6+offset,cell/128),0);
}
void main(){
 int id=gl_VertexID,cell=id/perCell;
 vec4 a=param(cell,0),b=param(cell,1),c=param(cell,2);
 vec4 d=param(cell,3),e=param(cell,4),f=param(cell,5);
 float home=grain.x,s=grain.y,r=grain.z,q=grain.w;
 float lift=spring.w,quiet=state.x,settled=state.y;
 vec2 air=texelFetch(signalMap,ivec2(id%1024,0),0).rg;
 vec2 gust=texelFetch(signalMap,ivec2(int(q*1023.),0),0).rg;
 float walk=c.y*(.32+1.22*q*q);
 vec2 drift=walk*(air+vec2(r,s)*gust.yx)*scale.xy;
 float fog=c.x*q*q*q*q;
 float split=q>.5?1.:-1.;
 float x=home+a.z+fog*scale.x*(.29*r+.17*gust.x)+lift*((a.x-home)*b.z+split*b.w+r*b.x+s*c.z*.54)+drift.x;
 float y=a.y+c.w*(fog*(s+.28*air.y)+lift*(b.y*s+r*a.w)+drift.y);
 float alpha=d.x*mix(.71+.29*q,.98-.25*q,style.x);
 if(style.y>0.){
   float fringe=(.16*s+.09*(q-.5))*(.55+.45*d.w);
   x+=mode.x*fringe/style.y;
   float dist=(split*b.w+r*b.x+s*c.z*.54)*style.y+fringe;
   alpha*=1.-lift*(.065+.73*smoothstep(.115,.355,abs(dist))+.11*(1.-d.w));
 }
 if(style.x>0. && id%perCell<int(style.z)){
    float j=float(id%perCell),theta=2.399963*j;
    vec2 center=a.xy+vec2(a.z,0.)+vec2(cos(theta),sin(theta))*1.09*sqrt(j/style.z)*scale.zw;
    vec2 point=mix(vec2(x,y),center,e.z);x=point.x;y=point.y;
 }
 vec2 target=vec2(x,y)+f.xy*((q-.5)*lift)+f.zw*(q*q*q*mode.x);
 float bed=e.x-state.z*depth;
 target.x=mix(target.x,home,quiet);
 target.y=mix(target.y,bed,quiet);
 vec2 offset=motion.xy-target;
 vec2 delta=(motion.zw+spring.x*offset)*spring.y;
 nextMotion=vec4(target+(offset+delta)*spring.z,(motion.zw-spring.x*delta)*spring.z);
 vec2 position=nextMotion.xy;
 float px=clamp(position.x*mode.z,0.,mode.z-1.001);
 int i=int(px);
 vec2 wave=mix(texelFetch(signalMap,ivec2(i,1),0).rg,texelFetch(signalMap,ivec2(i+1,1),0).rg,fract(px));
 position.y=mix(position.y-(wave.r+wave.g*(d.z+.19*q))*d.y,bed,settled);
 gl_Position=vec4(position*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
 gl_PointSize=3.;
 float tone=mix(e.y+.053*r+.048*s,.12+.75*depth+e.w+.04*s,quiet);
 if(mode.y<.5)tone=e.y+.054*r;
 float lookup=mode.y>.5?(tone+.19)/1.38:tone;
 vec3 rgb=texelFetch(inks,ivec2(int(clamp(lookup,0.,.99999)*1024.),0),0).rgb;
 alpha*=1.-quiet*(1.-.36*(1.-smoothstep(0.,1.,depth)));
 pigment=vec4(rgb,min(1.,alpha));
}`;

const deposit=`#version 300 es
precision highp float;
in vec4 pigment;
uniform float softness;
layout(location=0) out vec4 ink;
layout(location=1) out vec4 mass;
void main(){
 vec2 delta=(gl_PointCoord-.5)*3.;
 float radius=dot(delta,delta);
 float a=pigment.a*mix(1.05*exp(-2.68*radius),.81*exp(-2.06*radius),softness);
 // The first attachment uses source-over. A zero source alpha in the
 // second accumulates the sum of the individual opacities independently.
 ink=vec4(pigment.rgb*a,a);
 mass=vec4(a*.25,0.,0.,0.);
}`;
const triangle=`#version 300 es
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
// Reduce the premultiplied pigment layer by 4x4 using four bilinear samples.
// Encode density with a square root to preserve faint edges in RGBA8.
const reduceLight=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D pigmentMap;
uniform float paper;
in vec2 uv;
out vec4 light;
void main(){
 vec2 d=1./vec2(textureSize(pigmentMap,0));
 vec4 s=.25*(texture(pigmentMap,uv-d)+texture(pigmentMap,uv+d)
             +texture(pigmentMap,uv+vec2(d.x,-d.y))+texture(pigmentMap,uv+vec2(-d.x,d.y)));
 light=vec4(sqrt(abs(s.rgb-paper*s.a)),1.);
}`;

// Symmetric 13-tap Gaussian. Each off-centre fetch combines two neighbours.
const blurLight=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
uniform vec2 axis;
in vec2 uv;
out vec4 light;
vec3 density(float offset){
 vec3 value=texture(source,uv+axis*offset).rgb;
 return value*value;
}
void main(){
 vec3 sum=.19648255*density(0.);
 sum+=.29690696*(density(1.411765)+density(-1.411765));
 sum+=.09447040*(density(3.294118)+density(-3.294118));
 sum+=.01038136*(density(5.176471)+density(-5.176471));
 light=vec4(sqrt(sum),1.);
}`;
const finish=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D pigmentMap,weightMap,lightMap;
uniform vec4 effects;
uniform vec3 paper;
in vec2 uv;
out vec4 color;
void main(){
 vec4 raw=texelFetch(pigmentMap,ivec2(gl_FragCoord.xy),0);
 float a=raw.a;
 vec3 base=clamp(raw.rgb/max(a,.001),0.,1.);
 vec3 rgb=mix(paper,base,a);
 if(a>.001 && effects.x>0.){
   float crossMass=max(0.,4.*textureLod(weightMap,uv,0.).r-a-.009);
   float light=dot(base,vec3(.27,.6,.13));
   if(effects.y>.5){
     float gain=effects.x*crossMass/(crossMass+.055)*(1.-.55*light*light);
     rgb+=gain*(mix(vec3(a),vec3(1.),paper)-rgb)*(.36+.64*base);
   }else{
     float weight=effects.x*crossMass/(crossMass+.075)*(.49+.51*min(1.,light*2.3));
     vec3 screen=1.-2.*(1.-base)*(1.-base);
     vec3 ink=mix(2.*base*base,screen,step(vec3(.5),base));
     vec3 tone=paper.r>.5?min(ink,mix(base,ink,.55)):mix(base,ink,.65);
     float opacity=a+(1.-a)*min(1.,2.6*a);
     rgb=mix(rgb,mix(paper,tone,opacity),weight);
   }
 }
 vec3 halo=texture(lightMap,uv).rgb;
 vec3 amount=halo*halo*effects.z;
 float peak=max(amount.r,max(amount.g,amount.b));
 float dx=uv.x-.52;
 vec3 wash=amount*(.31+.69*exp(-9.*dx*dx))/(1.+1.275*peak);
 color=vec4(mix(rgb+wash*(1.-paper-rgb),paper,.90*effects.w),1.);
}`;

function program(gl,vs,fs,capture=false){
 const p=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
   const shader=gl.createShader(type);
   gl.shaderSource(shader,src);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
   gl.attachShader(p,shader);gl.deleteShader(shader);
 }
 if(capture)gl.transformFeedbackVaryings(p,['nextMotion'],gl.INTERLEAVED_ATTRIBS);
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 const locations={};
 return {p,u:key=>locations[key]??=gl.getUniformLocation(p,key)};
}

export function accelerated(canvas){
 if(!canvas.cloneNode||!globalThis.WebGL2RenderingContext)return null;
 // Acquire a context on a spare surface, leaving the original 2D path
 // available when acceleration or a required attachment is unavailable.
 const surface=canvas.cloneNode(false);
 const gl=surface.getContext('webgl2',{alpha:false,depth:false,antialias:false,failIfMajorPerformanceCaveat:true});
 if(!gl)return null;
 try{
   const device=new Particles(gl);
   canvas.replaceWith(surface);
   return device;
 }catch(err){console.warn('Particle acceleration unavailable',err);return null}
}
class Particles {
 constructor(gl){
   this.gl=gl;this.canvas=gl.canvas;
   this.motion=program(gl,move,deposit,true);
   this.reduce=program(gl,triangle,reduceLight);
   this.blur=program(gl,triangle,blurLight);
   this.lightTargets=[gl.createFramebuffer(),gl.createFramebuffer()];
   this.finish=program(gl,triangle,finish);
   this.target=gl.createFramebuffer();
   this.buffers=Array.from({length:4},()=>gl.createBuffer());
   this.textures=Array.from({length:7},()=>gl.createTexture());
   this.vaos=[gl.createVertexArray(),gl.createVertexArray()];
   this.hist=new Float32Array(1024);
   this.colors=new Uint8Array(4096);
   this.index=0;
   this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.failed=true});
 }
 resize(art){
   this.verify=true;
   const {gl,canvas}=this,w=canvas.width,h=canvas.height;
   if(Math.max(w,h)>gl.getParameter(gl.MAX_TEXTURE_SIZE)){this.failed=true;return}
   const n=art.grains.length/8;
   const rows=this.fieldRows=Math.ceil(art.columns*art.rows/128);
   this.cells=new Float32Array(rows*768*4);
   this.lineWidth=Math.max(1024,w);
   this.signal=new Float32Array(this.lineWidth*4);
   const state=new Float32Array(n*4);
   for(let i=0;i<n;i++){state[i*4]=art.grains[i*8];state[i*4+1]=art.grains[i*8+1]}
   for(const [i,data] of [state,state,art.grains,art.sandDepth].entries()){
     gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[i]);gl.bufferData(gl.ARRAY_BUFFER,data,i<2?gl.DYNAMIC_COPY:gl.STATIC_DRAW);
   }
   for(let i=0;i<2;i++){
     gl.bindVertexArray(this.vaos[i]);
     for(const [k,id] of [i,2,3].entries()){
       gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[id]);gl.enableVertexAttribArray(k);
       gl.vertexAttribPointer(k,k===2?1:4,gl.FLOAT,false,k===1?32:0,k===1?16:0);
     }
   }
   gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.bindVertexArray(null);
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
   const light=[this.lightWidth=Math.ceil(w/4),this.lightHeight=Math.ceil(h/4)];
   const sizes=[[768,rows],[this.lineWidth,2],[1024,1],[w,h],[w,h],light,light];
   for(let i=0;i<sizes.length;i++){
     gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,this.textures[i]);
     const filter=i===3||i>=5?gl.LINEAR:gl.NEAREST;
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
     for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
     gl.texImage2D(gl.TEXTURE_2D,0,i===0?gl.RGBA32F:i===1?gl.RG32F:gl.RGBA8,...sizes[i],0,i===1?gl.RG:gl.RGBA,i<2?gl.FLOAT:gl.UNSIGNED_BYTE,null);
     if(i===3||i===4)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i-3,gl.TEXTURE_2D,this.textures[i],0);
   }
   gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)this.failed=true;
   for(let i=0;i<2;i++){
     gl.bindFramebuffer(gl.FRAMEBUFFER,this.lightTargets[i]);
     gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.textures[i+5],0);
     if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)this.failed=true;
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
 }
 // These two quarter-size targets are allocated only when the canvas resizes.
 diffuse(paper,haze){
   const {gl,lightWidth:w,lightHeight:h,reduce,blur,lightTargets}=this;
   gl.viewport(0,0,w,h);
   gl.bindFramebuffer(gl.FRAMEBUFFER,lightTargets[0]);
   gl.useProgram(reduce.p);
   gl.uniform1i(reduce.u('pigmentMap'),3);
   gl.uniform1f(reduce.u('paper'),paper);
   gl.drawArrays(gl.TRIANGLES,0,3);

   const spread=Math.max(.85,Math.min(1.5,Math.min(w,h)/177))*(haze?1.30:1);
   gl.useProgram(blur.p);
   for(let pass=0;pass<2;pass++){
     gl.bindFramebuffer(gl.FRAMEBUFFER,lightTargets[1-pass]);
     gl.uniform1i(blur.u('source'),5+pass);
     gl.uniform2f(blur.u('axis'),pass?0:spread/w,pass?spread/h:0);
     gl.drawArrays(gl.TRIANGLES,0,3);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   gl.viewport(0,0,this.canvas.width,this.canvas.height);
 }
 clear(dark){
   const gl=this.gl,c=dark?0:1;gl.clearColor(c,c,c,1);gl.clear(gl.COLOR_BUFFER_BIT);
 }
 // Match the colour weights with a cumulative histogram of visible patches.
 palette(art,palette){
   const {hist,colors,cells}=this;
   const weighted=art.weights;
   if(weighted){
     art.coverage.makeRamp(palette,weighted);
     hist.fill(0);
     const end=art.rows*art.columns*24,bar=1-art.barHeight/art.height;
     let sum=0;
     for(let i=0;i<end;i+=24){
       const x=cells[i]+cells[i+2],y=cells[i+1];
       const mass=cells[i+12]*Math.max(.01,Math.min(1,6*x+.5,6.5-6*x,6*y+.5,6*(bar-y)+.5));
       const rank=(cells[i+17]+.19)*1024/1.38;
       for(let j=-3;j<=3;j++){
         const value=mass*(4-Math.abs(j));
         hist[Math.max(0,Math.min(1023,(rank+j*18)|0))]+=value;
         sum+=value;
       }
     }
     let acc=0;
     for(let j=0;j<1024;j++){const m=hist[j];hist[j]=(acc+.5*m)*1024/Math.max(.001,sum);acc+=m}
   }
   for(let j=0;j<1024;j++){
     const c=weighted?art.coverage.ramp[Math.min(1023,hist[j]|0)]:art.inks[j*47/1024|0];
     for(let k=0;k<3;k++)colors[4*j+k]=Math.max(0,Math.min(255,Math.round(c[k])));
   }
 }
 draw(art,dt,response,damping,sizeX,sizeY,quiet,settled,bedHeight,ribs,sign,rising,softness,palette){
   const {gl,canvas,motion,finish,signal,lineWidth}=this;
   const {cut}=art.design;
   this.palette(art,palette);
   for(let i=0;i<1024;i++){signal[i*2]=art.airX[i];signal[i*2+1]=art.airY[i]}
   for(let i=0,j=lineWidth*2;i<canvas.width;i++,j+=2){signal[j]=art.contour.lead[i];signal[j+1]=art.contour.drag[i]}
   gl.activeTexture(gl.TEXTURE0);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,768,this.fieldRows,gl.RGBA,gl.FLOAT,this.cells);
   gl.activeTexture(gl.TEXTURE1);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,lineWidth,2,gl.RG,gl.FLOAT,signal);
   gl.activeTexture(gl.TEXTURE2);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1024,1,gl.RGBA,gl.UNSIGNED_BYTE,this.colors);
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.useProgram(motion.p);
   const u=motion.u;
   gl.uniform1i(u('field'),0);gl.uniform1i(u('signalMap'),1);gl.uniform1i(u('inks'),2);
   gl.uniform1i(u('perCell'),art.perCell);
   gl.uniform4f(u('spring'),response,dt,damping,art.lift);
   gl.uniform4f(u('scale'),sizeX,sizeY,1/art.width,1/art.height);
   gl.uniform4f(u('mode'),art.lift*(1-rising),art.weights?1:0,canvas.width,sign);
   gl.uniform4f(u('style'),cut==='lattice'?1:0,cut==='prism'?ribs:0,art.coreCount,0);
   gl.uniform3f(u('state'),quiet,settled,bedHeight);
   gl.uniform1f(u('softness'),cut==='spectral'||cut==='prism'?1:0);
   gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.bindVertexArray(this.vaos[this.index]);
   this.index=1-this.index;
   gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,this.buffers[this.index]);
   gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,art.grains.length/8);gl.endTransformFeedback();
   gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);gl.bindVertexArray(null);gl.disable(gl.BLEND);
   const paper=art.dark?0:1;
   this.diffuse(paper,cut==='haze');
   gl.useProgram(finish.p);
   gl.uniform1i(finish.u('pigmentMap'),3);gl.uniform1i(finish.u('weightMap'),4);
   gl.uniform1i(finish.u('lightMap'),5);
   gl.uniform3f(finish.u('paper'),paper,paper,paper);
   gl.uniform4f(finish.u('effects'),art.overlay,art.screen?1:0,(cut==='haze'?2.4:3.8)*softness,settled);
   gl.drawArrays(gl.TRIANGLES,0,3);
   if(this.verify){this.failed=gl.getError()!==gl.NO_ERROR;this.verify=false}
 }
}


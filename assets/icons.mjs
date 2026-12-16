// Render the five-by-five Patina mark at each OS icon size. Node 22+.
import fs from 'node:fs'
import {deflateSync,crc32} from 'node:zlib'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
fs.mkdirSync('Patina.iconset',{recursive:true})
const be=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(tag,b){
 const body=Buffer.concat([Buffer.from(tag),b])
 return Buffer.concat([be(b.length),body,be(crc32(body))])
}
function png(n,win=false){
 const data=Buffer.alloc(n*(1+4*n)), side=win?.932:.811
 const samples=n<=128?8:3, clamp=x=>Math.max(0,Math.min(1,x))
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   let R=0,G=0,B=0,A=0
   for(let i=0;i<samples;i++)for(let j=0;j<samples;j++){
     let u=((x+(i+.5)/samples)/n-.5)/side,v=((y+(j+.5)/samples)/n-.5)/side
     const dist=y=>Math.hypot(Math.max(0,Math.abs(u)-.28),Math.max(0,Math.abs(y)-.28))-.22
     const d=dist(v)
     if(d>0){A+=.18*Math.exp(-Math.max(0,dist(v-.018))*60);continue}
     const dx=Math.round(u/.16),dy=Math.round(v/.16)
     const dot=Math.hypot(u-.16*dx,v-.16*dy)<(n<=24?.056:.046)?clamp((2.82-Math.hypot(dx,dy))/1.65):0
     const white=d>-.004?231:255
     R+=white*(1-dot)+52*dot;G+=white*(1-dot)+46*dot;B+=white*(1-dot)+38*dot;A++
   }
   const k=y*(1+4*n)+x*4+1
   if(A)data.set([R/A,G/A,B/A,255*A/samples**2].map(Math.round),k)
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([be(n),be(n),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))])
}
for(const n of [16,32,128,256,512])for(const s of [1,2])fs.writeFileSync('Patina.iconset/icon_'+n+'x'+n+(s===2?'@2x':'')+'.png',png(n*s))
const sizes=[16,24,32,48,64,128,256],header=Buffer.alloc(6+16*sizes.length)
header[2]=1;header[4]=sizes.length
let offset=header.length
const frames=sizes.map((n,i)=>{
 const p=6+i*16, b=png(n,true)
 header[p]=header[p+1]=n%256;header[p+4]=1;header[p+6]=32
 header.writeUInt32LE(b.length,p+8);header.writeUInt32LE(offset,p+12);offset+=b.length
 return b
})
fs.writeFileSync('Patina.ico',Buffer.concat([header,...frames]))

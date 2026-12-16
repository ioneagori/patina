// MusicBrainz permits one search per second per client. Count retries as well.
let nextSearch = 0;

async function queryMusicBrainz(query, signal) {
  const url = new URL('https://musicbrainz.org/ws/2/recording');
  url.search = new URLSearchParams({ query, limit: 12, fmt: 'json' });
  for (let retry = 0; ; retry++) {
    signal?.throwIfAborted();
    const delay = Math.max(0, nextSearch - Date.now());
    nextSearch = Date.now() + delay + 1100;
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    signal?.throwIfAborted();
    const response = await fetch(url, { signal });
    if (response.ok) return (await response.json()).recordings;
    if (retry >= 2 || ![429, 503].includes(response.status)) {
      throw new Error('MusicBrainz search is unavailable.');
    }
    nextSearch = Math.max(nextSearch, Date.now() + (retry + 1) * 1100);
  }
}

function clean(value) {
  return String(value || '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().toLowerCase();
}

export async function searchCovers(title, artist, album, signal) {
  const name = clean(title || album);
  if (!name) return [];
  const performer = clean(artist);
  // Allow free-form title / artist input in a single search box.
  const query = performer
    ? 'recording:"' + name + '" AND artist:"' + performer + '"'
    : name;
  let recordings = await queryMusicBrainz(query, signal);
  if (!recordings.length && performer) {
    const primary = clean(artist.split(/\s+(?:feat\.?|ft\.?|with)\s+|,|&/i)[0]);
    const mainTitle = clean(title.replace(/\s*[(\[].*?[)\]]/g, ''));
    recordings = await queryMusicBrainz('recording:"' + (mainTitle || name) + '" AND artist:"' + primary + '"', signal);
  }
  const candidates = [];
  for (const track of recordings) {
    const artistName = (track['artist-credit'] || [])
      .map(credit => credit.name + (credit.joinphrase || '')).join('');
    for (const release of track.releases || []) {
      const group = release['release-group'];
      if (!group?.id) continue;
      let rank = Number(track.score);
      if (album && clean(group.title) === clean(album)) rank += 50;
      if (release.status === 'Official') rank += 2;
      if (group['primary-type'] === 'Album') rank += 1;
      if (group['secondary-types']?.includes('Compilation')) rank -= 10;
      candidates.push({
        title: track.title,
        artist: artistName,
        album: group.title,
        cover: 'https://coverartarchive.org/release-group/' + group.id + '/front-250',
        releaseCover: release.id ? 'https://coverartarchive.org/release/' + release.id + '/front-250' : '',
        rank
      });
    }
  }
  const results = new Map();
  for (const { rank, ...track } of candidates.sort((a, b) => b.rank - a.rank)) {
    if (!results.has(track.cover)) results.set(track.cover, track);
    if (results.size >= 12) break;
  }
  return Array.from(results.values());
}

function distance(a, b) {
  return 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;
}

// Lighting can split a neutral background into many shades. Preserve up to
// two supported hue peaks before fitting the remaining tonal clusters.
function hue(r,g,b){
  if(Math.max(r,g,b)-Math.min(r,g,b)<36)return -1;
  const angle=Math.atan2(1.73205*(g-b),2*r-g-b)*180/Math.PI;
  return angle<0?angle+360:angle;
}
function gap(a,b){
  const d=Math.abs(a-b);
  return Math.min(d,360-d);
}
function accentGroups(pixels){
  const bins=new Uint32Array(180);
  let total=0;
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<128)continue;
    total++;
    const h=hue(pixels[i],pixels[i+1],pixels[i+2]);
    if(h>=0)bins[Math.floor(h/2)]++;
  }
  const centers=[];
  for(let k=0;k<2;k++){
    let best=0,peak=-1;
    for(let i=0;i<180;i++){
      if(!bins[i]||bins[i]<bins[(i+179)%180]||bins[i]<bins[(i+1)%180]||centers.some(h=>gap(h,2*i+1)<11))continue;
      let n=0,score=0;
      for(let j=-5;j<=5;j++){
        const mass=bins[(i+j+180)%180];
        n+=mass;
        score+=mass*(6-Math.abs(j));
      }
      // Ignore compression noise, broad gradients and dominant hues.
      if(n<Math.max(3,total*.0007)||n>total*.18||score<3.6*n)continue;
      if(score>best){best=score;peak=i*2+1;}
    }
    if(peak<0)break;
    centers.push(peak);
  }
  return centers.map(angle=>({angle,light:new Uint32Array(256),sum:[0,0,0],count:0}));
}

export function swatches(pixels) {
  const accents=accentGroups(pixels);
  const labels=new Uint8Array(pixels.length/4);
  // Merge close pixels into histogram bins before weighted colour clustering.
  const bins = new Map();
  let total=0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    total++;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    if(accents.length){
      const h=hue(r,g,b);
      let best=10,slot=-1;
      if(h>=0)for(let j=0;j<accents.length;j++){
        const d=gap(h,accents[j].angle);
        if(d<best){best=d;slot=j;}
      }
      if(slot>=0){
        const group=accents[slot];
        group.light[Math.round(.25*r+.6*g+.15*b)]++;
        group.count++;
        labels[i>>2]=slot+1;
        continue;
      }
    }
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
    if (!bins.has(key)) bins.set(key, [0, 0, 0, 0]);
    const bin = bins.get(key);
    bin[0] += r;
    bin[1] += g;
    bin[2] += b;
    bin[3]++;
  }
  if (!bins.size) throw new Error('No visible pixels in cover.');
  const colors = Array.from(bins.values(), ([r, g, b, n]) => [r / n, g / n, b / n, n]);
  const centers = [colors.reduce((a, b) => a[3] > b[3] ? a : b)];
  // Use up to four broad tones plus up to two high-contrast accents.
  // Reserve seeds for small patches, but never increase their final area.
  const area=colors.reduce((s,c)=>s+c[3],0);
  while (centers.length < Math.min(6-accents.length, colors.length)) {
    let best = 0;
    let next;
    for (const color of colors) {
      const accent=centers.length>=4;
      const separation=Math.min(...centers.map(c=>distance(c,color)));
      if(separation<(accent?9000:550))continue;
      if(accent && color[3]<area*.00008)continue;
      const chroma=Math.max(color[0],color[1],color[2])-Math.min(color[0],color[1],color[2]);
      const score=separation*(accent?Math.pow(color[3],.16)*(1+chroma/110):Math.sqrt(color[3]));
      if (score > best) {
        best = score;
        next = color;
      }
    }
    if(!next)break;
    centers.push(next);
  }
  for (let pass = 0; pass < 10; pass++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const color of colors) {
      let closest = 0;
      for (let j = 1; j < centers.length; j++) {
        if (distance(color, centers[j]) < distance(color, centers[closest])) closest = j;
      }
      const sum = sums[closest];
      for (let i = 0; i < 3; i++) sum[i] += color[i] * color[3];
      sum[3] += color[3];
    }
    sums.forEach(([r, g, b, count], i) => {
      if (count) centers[i] = [r / count, g / count, b / count, count];
    });
  }
  // Reassign individual original samples after convergence, including any
  // pixels too rare to seed a centre. Keep coverage independent of saturation.
  const counts=centers.map(()=>0);
  const sample=[0,0,0];
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<128||labels[i>>2])continue;
    sample[0]=pixels[i];sample[1]=pixels[i+1];sample[2]=pixels[i+2];
    let best=Infinity,slot=0;
    for(let j=0;j<centers.length;j++){
      const d=distance(sample,centers[j]);
      if(d<best){best=d;slot=j;}
    }
    counts[slot]++;
  }
  // Take the lit side of each hue, keeping the area of its shadows.
  for(const group of accents){
    let n=0,lo=0,hi=255;
    for(let l=0;l<256;l++){
      n+=group.light[l];
      if(n<group.count*.66)lo=l+1;
      if(n>=group.count*.975){hi=l;break;}
    }
    group.lo=lo;group.hi=hi;group.samples=0;
  }
  for(let i=0;i<labels.length;i++){
    if(!labels[i])continue;
    const group=accents[labels[i]-1],p=4*i;
    const l=Math.round(.25*pixels[p]+.6*pixels[p+1]+.15*pixels[p+2]);
    if(l<group.lo||l>group.hi)continue;
    for(let k=0;k<3;k++)group.sum[k]+=pixels[p+k];
    group.samples++;
  }
  for(const group of accents){
    centers.push(group.sum.map(n=>n/group.samples));
    counts.push(group.count);
  }
  const ranked=centers.map((c,i)=>({
    hex:'#'+c.slice(0,3).map(n=>Math.round(n).toString(16).padStart(2,'0')).join(''),
    count:counts[i]
  })).filter(c=>c.count).sort((a,b)=>b.count-a.count);
  const palette=ranked.map(c=>c.hex);
  palette.weights=ranked.map(c=>c.count/total);
  return palette;
}

// Only trim symmetric, near-black video letterboxing from YouTube thumbnails.
function trimBars(data,w,h){
  function margin(size,step,stride,length){
    const blank=k=>{
      let noise=0;
      for(let j=0;j<length;j++){
        const i=4*(step*k+j*stride);
        if(data[i]+data[i+1]+data[i+2]>57 && ++noise>length*.025)return false;
      }
      return true;
    };
    let n=0;
    while(n<size*.32 && blank(n)&&blank(size-1-n))n++;
    return n>=size*.04 && n<size*.32?n:0;
  }
  let x=margin(w,1,w,h);
  const y=margin(h,w,1,w);
  // Some music thumbnails pad a square album with charcoal, not black.
  // Require uniform matching rails and an actual edge at the square.
  const rail=Math.round((w-h+2*y)/2);
  if(rail>w*.055 && rail<w*.29 && x<rail*.9){
    const ref=4*(Math.floor(h/2)*w+Math.floor(rail/2));
    const gray=(data[ref]+data[ref+1]+data[ref+2])/3;
    if(gray<90){
      let same=0,n=0,edge=0;
      for(let j=y+2;j<h-y-2;j++)for(const side of [0,1]){
        for(let k=2;k<rail-2;k+=3){
          const p=4*(j*w+(side?w-k-1:k));n++;
          if(Math.max(Math.abs(data[p]-gray),Math.abs(data[p+1]-gray),Math.abs(data[p+2]-gray))<10)same++;
        }
        const q=4*(j*w+(side?w-rail-4:rail+3));
        if(Math.abs(data[q]-gray)+Math.abs(data[q+1]-gray)+Math.abs(data[q+2]-gray)>44)edge++;
      }
      if(n>0 && same/n>.98 && edge>.44*(h-2*y))x=rail;
    }
  }
  if(!x&&!y)return data;
  const out=new Uint8ClampedArray(4*(w-2*x)*(h-2*y));
  for(let j=y;j<h-y;j++)out.set(data.subarray(4*(w*j+x),4*(w*(j+1)-x)),4*(w-2*x)*(j-y));
  return out;
}

export async function getPalette(url, signal) {
  signal?.throwIfAborted();
  const image = new Image();
  image.crossOrigin = 'anonymous';
  const abort = () => image.removeAttribute('src');
  signal?.addEventListener('abort', abort, { once: true });
  try {
    image.src = url;
    await image.decode();
    signal?.throwIfAborted();
    const canvas = document.createElement('canvas');
    if(url.startsWith("https://i.ytimg.com/")&&image.naturalWidth<=120)throw Error("Thumbnail unavailable");
    const scale=Math.min(1,512/Math.max(image.naturalWidth,image.naturalHeight));
    const w=canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    const h=canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
    context.drawImage(image,0,0,w,h);
    const pixels=context.getImageData(0,0,w,h).data;
    return swatches(/^https:\/\/i\.ytimg\.com\//i.test(url)?trimBars(pixels,w,h):pixels);
  } finally {
    signal?.removeEventListener('abort', abort);
    signal?.throwIfAborted();
  }
}


// Try all official artwork providers before falling back to slower archive redirects.
export async function automaticCover(info, signal) {
  const read = async (url, ms) => {
    const colors = await getPalette(url, AbortSignal.any([signal, AbortSignal.timeout(ms)]));
    return {cover:url, colors};
  };
  const direct = (info.covers || []).map(url => read(url, 4500));
  const archive = async () => {
    const matches = await searchCovers(info.title, info.artist, info.album,
      AbortSignal.any([signal, AbortSignal.timeout(9500)]));
    // A missing track is preferable to using an unrelated search result.
    const similar = (a,b) => {
      const x = clean(a).replace(/ /g,''), y = clean(b).replace(/ /g,'');
      return x && y && (x === y || (Math.min(x.length,y.length) >= 4 && (x.includes(y) || y.includes(x))));
    };
    const urls = matches.filter(item => similar(item.title,info.title) && similar(item.artist,info.artist)).slice(0,3).flatMap(match => [match.cover,match.releaseCover]).filter(Boolean);
    return Promise.any(urls.map(url => read(url,8000)));
  };
  if (direct.length) {
    try { return await Promise.any(direct); }
    catch { signal.throwIfAborted(); }
  }
  return archive();
}

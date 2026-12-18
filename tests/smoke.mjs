import fs from 'node:fs';
import assert from 'node:assert/strict';
for (const dir of ['web','windows/overrides']){
const {Artwork}=await import('../web/art.js');
const {emptyAudio}=await import('../web/audio.js');
const code=fs.readFileSync(dir+'/app.js','utf8').split('let forceFrame = true;')[1].split('updateBlend(false);')[0]+'updateBlend(false);';
const html=fs.readFileSync(dir+'/index.html','utf8');
assert(html.includes('app.js?v=293')&&html.includes('id="strength"'));
const search=html.split('id="library"')[1].split('</dialog>')[0];
assert(search.includes('id="files"') && search.includes('id="search"'));
assert(!/id="upload"|type="file"|use a cover image/i.test(search));
assert(!/use a cover image|or use an image|\$\('upload'\)/i.test(fs.readFileSync(dir+'/app.js','utf8')));
const ids={};const el=()=>({style:{setProperty(){}},setAttribute(k,v){this[k]=v}});
ids.blends={children:['focus','overlay','screen'].map(blend=>({...el(),dataset:{blend}}))};
const $=id=>ids[id]??=el();let data;const store={getItem:()=>data,setItem:(k,v)=>data=v};
const setup=()=>{const art={};Function('$','localStorage','art','let forceFrame;'+code)($,store,art);return art};
const a=setup();assert.equal(a.overlay,.55);ids.blends.children[2].onclick();assert.equal(a.overlay,.65);assert(a.screen);
ids.strength.oninput({target:{value:'78'}});assert.equal(setup().overlay,.78);
ids.blends.children[0].onclick();assert.equal(setup().overlay,0);
ids.blends.children[1].onclick();assert.equal(setup().overlay,.55);
globalThis.window={devicePixelRatio:1};
const ctx={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
for(const dark of [true,false]){
const art=new Artwork({clientWidth:430,clientHeight:288,getContext:()=>ctx});
art.dark=dark;art.regenerate(626); const c=['#bce1d7','#312d1d','#7da8a9','#48565b','#d8d9a9','#798e8d'];c.weights=[.47,.19,.13,.09,.07,.05];art.setPalette(c,true);
const audio=Object.assign(emptyAudio(),{measured:true,level:.67,bass:.58,mid:.36,high:.2,sustain:.59,brightness:.4,pressure:.25});
for(let i=1;i<32;i++)art.draw(i*.06,audio);
const p=art.coverage.print;assert(p.size>1000);
const base=art.frame.data.slice(),sc=base.slice(),ov=base.slice();p.show(sc,.65,true,dark);p.show(ov,.55,false,dark);
assert.notDeepEqual(ov,base);assert.notDeepEqual(sc,base);
for(let i=0;i<base.length;i++){assert(sc[i]>=base[i]);if(!p.cross[i>>>2])assert.equal(ov[i],base[i])}
console.log(dir,dark?'dark':'light','OK',p.size);
}
}

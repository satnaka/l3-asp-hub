// GIF89a with a shared palette and transparent update rectangles. The track image
// is written once. Subsequent frames encode just the pixels touched by a train.
function lzw(pixels) {
  let dict=new Map(), next=258, width=9, bits=0, count=0;
  const bytes=[];
  function write(code) {
    bits|=code<<count;count+=width;
    while(count>=8){bytes.push(bits&255);bits>>>=8;count-=8;}
  }
  write(256);let prefix=pixels[0]||0;
  for(let i=1;i<pixels.length;i++) {
    const suffix=pixels[i],key=prefix*256+suffix,found=dict.get(key);
    if(found!==undefined){prefix=found;continue;}
    write(prefix);
    if(next<4096) {
      dict.set(key,next++);
      if(next>(1<<width)&&width<12)width++;
    } else {write(256);dict=new Map();next=258;width=9;}
    prefix=suffix;
  }
  write(prefix);write(257);if(count)bytes.push(bits&255);
  return Uint8Array.from(bytes);
}
const low=n=>n&255,high=n=>n>>8&255;
export class Gif {
  constructor(width,height,palette) {
    const label=s=>Array.from(s,c=>c.charCodeAt(0));
    this.chunks=[Uint8Array.from([...label('GIF89a'),low(width),high(width),low(height),high(height),247,0,0]),
      palette,Uint8Array.from([33,255,11,...label('NETSCAPE2.0'),3,1,0,0,0])];
  }
  frame(indices,x,y,w,h,delay,transparent) {
    this.chunks.push(Uint8Array.from([33,249,4,transparent?5:4,low(delay),high(delay),0,0,44,low(x),high(x),low(y),high(y),low(w),high(w),low(h),high(h),0,8]));
    const zip=lzw(indices);
    for(let i=0;i<zip.length;i+=255){const s=zip.subarray(i,i+255);this.chunks.push(Uint8Array.of(s.length),s);}
    this.chunks.push(Uint8Array.of(0));
  }
  finish(){return new Blob([...this.chunks,Uint8Array.of(59)],{type:'image/gif'});}
}
export function makePalette(theme) {
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const table=[[0,0,0]];const add=c=>{if(table.length<256&&!table.slice(1).some(t=>t.every((v,i)=>v===c[i])))table.push(c);};
  Object.values(theme).forEach(v=>add(rgb(v)));add([255,255,255]);add([239,247,255]);add([255,245,204]);
  // Prioritize antialias ramps between the actual text/rails and the current
  // background. Every data color is directly represented even in dark mode.
  for(const name of ['ink','subtle','rail','route','shuttle','fail','strip','train','train2','edge','grid']) {
    const a=rgb(theme[name]),b=rgb(theme.paper);
    for(let i=1;i<12;i++)add(a.map((v,j)=>Math.round((v*i+b[j]*(12-i))/12)));
  }
  for(let r=0;r<5;r++)for(let g=0;g<5;g++)for(let b=0;b<5;b++)add([r,g,b].map(k=>Math.round(k*255/4)));
  while(table.length<256)table.push(table.at(-1));
  // Exact colors win before the small nearest-color cache.
  const exact=new Map(table.slice(1).map((c,i)=>[(c[0]<<16)+(c[1]<<8)+c[2],i+1]));
  const cache=new Uint8Array(32768);
  function index(r,g,b) {
    const e=exact.get((r<<16)+(g<<8)+b);if(e)return e;
    const key=(r>>3)<<10|(g>>3)<<5|b>>3;
    if(cache[key])return cache[key];
    let distance=Infinity,best=1;
    for(let i=1;i<table.length;i++){
      const c=table[i],d=2*(r-c[0])**2+3*(g-c[1])**2+(b-c[2])**2;
      if(d<distance){best=i;distance=d;}
    }
    cache[key]=best;return best;
  }
  function convert(data){
    const out=new Uint8Array(data.length/4);
    for(let i=0,j=0;i<data.length;i+=4,j++)out[j]=index(data[i],data[i+1],data[i+2]);
    return out;
  }
  return {palette:Uint8Array.from(table.flat()),convert};
}

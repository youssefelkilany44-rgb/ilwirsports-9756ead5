/** Bounded GIF87a/89a validation; count decoded LZW indices without allocating pixel buffers. */
export const MAX_GIF_BYTES=4*1024*1024;
export const MAX_GIF_FRAMES=60;
export const MAX_GIF_CANVAS_WORK=16_000_000;
const fail=()=>{throw new Error("Invalid or oversized GIF animation.")};
function validateLzw(data:Uint8Array,min:number,pixels:number,palette:number){
 if(min<2||min>8)fail();
 const clear=1<<min,end=clear+1;
 const lengths=new Uint32Array(4096),first=new Uint16Array(4096);
 for(let i=0;i<clear;i++){lengths[i]=1;first[i]=i}
 let bit=0,next=end+1,size=min+1,prev=-1,decoded=0,started=false,steps=0;
 while(bit+size<=data.length*8){
  if(++steps>pixels*2+1024)fail();
  let code=0;for(let k=0;k<size;k++)code|=((data[(bit+k)>>3]>>((bit+k)&7))&1)<<k;bit+=size;
  if(!started&&code!==clear)fail();
  if(code===clear){next=end+1;size=min+1;prev=-1;started=true;continue}
  if(code===end){if(decoded!==pixels)fail();return}
  if(code>next||code===next&&(prev<0||next>=4096)||code<clear&&code>=palette)fail();
  const count=code===next?lengths[prev]+1:lengths[code];
  const leading=code===next?first[prev]:first[code];
  if(!count||leading>=palette||(decoded+=count)>pixels)fail();
  if(prev>=0&&next<4096){lengths[next]=lengths[prev]+1;first[next]=first[prev];next++;if(next===(1<<size)&&size<12)size++}
  prev=code;
 }
 fail();
}
export function verifyGif(bytes:Uint8Array){
 const b=bytes;if(b.length<14||b.length>MAX_GIF_BYTES)fail();
 const tag=String.fromCharCode(...b.subarray(0,6));if(tag!=="GIF87a"&&tag!=="GIF89a")fail();
 const u16=(i:number)=>b[i]|b[i+1]<<8;
 const width=u16(6),height=u16(8);
 if(!width||!height||width>1024||height>1024)fail();
 let p=13,frames=0,work=0,global=0;
 const skip=(n:number)=>{if(p+n>b.length)fail();p+=n};
 if(b[10]&128){global=1<<((b[10]&7)+1);skip(global*3)}
 const blocks=(collect=false)=>{
  const chunks:Uint8Array[]=[];let total=0;
  while(p<b.length){const n=b[p++];if(!n){const out=new Uint8Array(collect?total:0);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}return out}
   if(p+n>b.length)fail();if(collect){chunks.push(b.subarray(p,p+n));total+=n}skip(n);
  }return fail() as never;
 };
 while(p<b.length){
  const marker=b[p++];
  if(marker===0x3b){if(!frames||p!==b.length)fail();return {width,height,frames,canvasPixels:work}}
  if(marker===0x21){
   if(p>=b.length)fail();const label=b[p++];
   if(label===0xf9){if(b[p]!==4||p+6>b.length||b[p+5]!==0)fail();skip(6)}
   else if(label===0xff||label===0xfe)blocks();
   else fail(); // Plain-text and unknown rendering extensions intentionally unsupported.
   continue;
  }
  if(marker!==0x2c||p+9>b.length)fail();
  const left=u16(p),top=u16(p+2),w=u16(p+4),h=u16(p+6),flags=b[p+8];skip(9);
  if(!w||!h||left+w>width||top+h>height||++frames>MAX_GIF_FRAMES||(work+=width*height)>MAX_GIF_CANVAS_WORK)fail();
  let palette=global;if(flags&128){palette=1<<((flags&7)+1);skip(palette*3)}
  if(!palette||p>=b.length)fail();const min=b[p++];validateLzw(blocks(true),min,w*h,palette);
 }
 return fail() as never;
}

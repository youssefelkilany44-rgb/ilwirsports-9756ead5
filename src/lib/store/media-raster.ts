import {artworkMime} from "./merchant-artwork";
import {z} from "zod";
export const MAX_RASTER_PIXELS=4_000_000;
export const MAX_RASTER_SIDE=4096;
export const rasterMimes=["image/jpeg","image/png","image/webp"] as const;
export function isRasterMime(mime:string):boolean{return rasterMimes.some(m=>m===mime)}
export function rasterSize(b:Uint8Array){
 if(b.byteLength>8*1024*1024)throw new Error("Raster exceeds 8 MB processing limit.");
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength), mime=artworkMime(b);
 const tag=(i:number,n:number)=>String.fromCharCode(...b.subarray(i,i+n));
 let width=0,height=0;
 if(mime==="image/png"&&b.length>=33&&tag(12,4)==="IHDR"&&v.getUint32(8)===13){
  width=v.getUint32(16);height=v.getUint32(20);
  let ended=false;
  for(let i=8;i+12<=b.length;){
   const len=v.getUint32(i),kind=tag(i+4,4),end=i+12+len;
   if(end>b.length)throw new Error("Malformed PNG chunk.");
   if(["acTL","fcTL","fdAT"].includes(kind))throw new Error("Animated PNG is not supported; use a bounded GIF.");
   if(kind==="IEND"){if(len!==0||end!==b.length)throw new Error("Malformed PNG end.");ended=true;break}
   i=end;
  }
  if(!ended)throw new Error("Incomplete PNG.");
 }else if(mime==="image/jpeg"){
  for(let i=2;i+4<=b.length;){
   if(b[i++]!==255)break;
   while(b[i]===255)i++;
   const marker=b[i++];if(marker===0xd9||marker===0xda)break;
   if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
   if(i+2>b.length)break;
   const len=v.getUint16(i);
   if(len<2||i+len>b.length)break;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8){
    height=v.getUint16(i+3);width=v.getUint16(i+5);break;
   }
   i+=len;
  }
 }else if(mime==="image/webp"&&b.length>=26){
  const le24=(i:number)=>b[i]+(b[i+1]<<8)+(b[i+2]<<16);
  let canvas:{width:number;height:number}|null=null;
  if(v.getUint32(4,true)+8!==b.length)throw new Error("Malformed WebP container.");
  for(let i=12;i+8<=b.length;){
   const kind=tag(i,4),len=v.getUint32(i+4,true),start=i+8,end=start+len;
   if(end+(len%2)>b.length)throw new Error("Malformed WebP chunk.");
   if(kind==="VP8X"){
    if(canvas||len!==10||b[start]&2)throw new Error("Unsupported animated or malformed WebP.");
    canvas={width:le24(start+4)+1,height:le24(start+7)+1};
   }else if(kind==="ANIM"||kind==="ANMF")throw new Error("Animated WebP is not supported for raster editing.");
   else if(kind==="VP8 "||kind==="VP8L"){
    if(width||height)throw new Error("Multiple WebP images are unsupported.");
    if(kind==="VP8 "&&len>=10&&b[start+3]===157&&b[start+4]===1&&b[start+5]===42){
     width=v.getUint16(start+6,true)&0x3fff;height=v.getUint16(start+8,true)&0x3fff;
    }else if(kind==="VP8L"&&len>=5&&b[start]===0x2f){
     const bits=v.getUint32(start+1,true);width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;
    }else throw new Error("Invalid WebP image header.");
   }
   i=end+(len%2);
  }
  if(canvas&&(canvas.width!==width||canvas.height!==height))throw new Error("WebP canvas does not match image frame.");
 }
 if(!width||!height||width>MAX_RASTER_SIDE||height>MAX_RASTER_SIDE||width*height>MAX_RASTER_PIXELS)throw new Error("Invalid or oversized raster dimensions (maximum 4 megapixels).");
 return {width,height};
}
export const mediaTransformSchema=z.object({
 id:z.string().uuid(),
 width:z.number().int().min(32).max(2048),
 height:z.number().int().min(32).max(2048),
 mode:z.enum(["contain","crop"]),
 focalX:z.number().min(0).max(1).default(.5),
 focalY:z.number().min(0).max(1).default(.5),
}).strict();
export type MediaTransform=z.infer<typeof mediaTransformSchema>;
export function rasterGeometry(source:{width:number;height:number},d:Pick<MediaTransform,"width"|"height"|"mode"|"focalX"|"focalY">){
 const {width:w,height:h}=source;
 const ratio=d.width/d.height;
 let cw=w,ch=h;
 if(d.mode==="crop"){
  if(w/h>ratio)cw=Math.max(1,Math.round(h*ratio));
  else ch=Math.max(1,Math.round(w/ratio));
 }
 const x=Math.max(0,Math.min(w-cw,Math.round(w*d.focalX-cw/2)));
 const y=Math.max(0,Math.min(h-ch,Math.round(h*d.focalY-ch/2)));
 const scale=Math.min(1,d.width/cw,d.height/ch);
 return {x1:x,y1:y,x2:x+cw,y2:y+ch,width:Math.max(1,Math.round(cw*scale)),height:Math.max(1,Math.round(ch*scale))};
}

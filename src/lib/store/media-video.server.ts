import {BufferSource,EncodedPacketSink,Input,MP4,WEBM} from "mediabunny";
import {MEDIA_MAX} from "./media-library";
const MAX_SECONDS=180,MAX_VIDEO_PACKETS=10800,MAX_AUDIO_PACKETS=100000,MAX_ELEMENTS=100000;
const fail=():never=>{throw new Error("Invalid or unsupported video container.")};
const fits=(w:number,h:number)=>Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=1920&&h<=1920&&w*h<=2073600;
function mp4Preflight(b:Uint8Array){
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u32=(i:number)=>v.getUint32(i);
 const name=(i:number)=>String.fromCharCode(...b.subarray(i,i+4));
 let total=0,moov=0,mdat=0;
 function walk(start:number,end:number,depth=0){
  if(depth>8)fail();
  for(let i=start;i<end;){
   if(i+8>end||++total>MAX_ELEMENTS)fail();
   let len=u32(i),header=8;const type=name(i+4);
   if(len===1){if(i+16>end)fail();const size=v.getBigUint64(i+8);if(size>BigInt(b.length))fail();len=Number(size);header=16;}
   if(len===0||len<header||i+len>end)fail();
   const p=i+header,q=i+len,n=q-p;
   if(depth===0){
    if(i===0&&type!=="ftyp")fail();
    if(type==="moov")moov++;if(type==="mdat"&&n>0)mdat++;
    if(type==="moof")throw new Error("Export a finalized, non-fragmented MP4.");
   }
   if(["moov","trak","mdia","minf","stbl","dinf"].includes(type))walk(p,q,depth+1);
   if(["stts","ctts","stsc","stco","co64","stss"].includes(type)){
    if(n<8)fail();
    const count=u32(p+4),unit=type==="stsc"?12:["stts","ctts","co64"].includes(type)?8:4;
    if(count>MAX_AUDIO_PACKETS||8+count*unit>n)fail();
    if(type==="stts"){let samples=0;for(let j=0;j<count;j++){samples+=u32(p+8+j*8);if(samples>MAX_AUDIO_PACKETS)fail();}}
   }
   if(type==="stsz"){
    if(n<12)fail();const sampleSize=u32(p+4),count=u32(p+8);
    if(count>MAX_AUDIO_PACKETS||(sampleSize===0?12+count*4>n:sampleSize*count>b.length))fail();
   }
   if(type==="stz2"){
    if(n<12)fail();const bits=b[p+7],count=u32(p+8);
    if(![4,8,16].includes(bits)||count>MAX_AUDIO_PACKETS||12+Math.ceil(count*bits/8)>n)fail();
   }
   if(type==="stsd"){if(n<8||u32(p+4)>4)fail();}
   if(type==="dref"){
    if(n<8||u32(p+4)!==1||n<20||name(p+12)!=="url "||u32(p+8)!==12||(u32(p+16)&1)!==1)fail();
   }
   i=q;
  }
 }
 walk(0,b.length);
 if(moov!==1||mdat<1)fail();
}
function webmPreflight(b:Uint8Array){
 let total=0,segment=0,header=0,tracks=0,clusters=0,docType="";
 function vint(i:number,end:number,id:boolean){
  if(i>=end||!b[i])fail();let mask=128,n=1;
  while(!(b[i]&mask)){mask>>=1;n++;}
  if(n>(id?4:8)||i+n>end)fail();
  let value=BigInt(id?b[i]:b[i]&(mask-1));
  for(let j=1;j<n;j++)value=(value<<8n)|BigInt(b[i+j]);
  const unknown=!id&&value===(1n<<BigInt(n*7))-1n;
  if(!unknown&&value>BigInt(Number.MAX_SAFE_INTEGER))fail();
  return {n,value:unknown?-1:Number(value)};
 }
 const masters=new Set([0x1a45dfa3,0x18538067,0x114d9b74,0x4dbb,0x1549a966,0x1654ae6b,0xae,0xe0,0xe1,0x1f43b675,0xa0,0x1c53bb6b,0xbb,0xb7,0x1254c367,0x7373,0x63c0,0x67c8]);
 function walk(start:number,end:number,parent:number,depth=0){
  if(depth>12)fail();
  for(let i=start;i<end;){
   if(++total>MAX_ELEMENTS)fail();
   const id=vint(i,end,true),size=vint(i+id.n,end,false),p=i+id.n+size.n;
   const q=size.value===-1?end:p+size.value;
   if(q>end||q<p||(size.value===-1&&(id.value!==0x18538067||depth!==0)))fail();
   if(depth===0){
    if(i===0&&id.value!==0x1a45dfa3)fail();
    if(id.value===0x1a45dfa3)header++;else if(id.value===0x18538067)segment++;else fail();
   }
   if(id.value===0x4282&&parent===0x1a45dfa3){if(q-p>16)fail();docType=new TextDecoder().decode(b.subarray(p,q));}
   if(id.value===0x1654ae6b&&parent===0x18538067)tracks++;
   if(id.value===0x1f43b675&&parent===0x18538067)clusters++;
   // Reject attachments, chapters and encrypted/encoded tracks. Only self-contained video.
   if([0x1941a469,0x1043a770,0x6d80].includes(id.value))fail();
   if(masters.has(id.value))walk(p,q,id.value,depth+1);
   i=q;
  }
 }
 walk(0,b.length,0);
 if(header!==1||segment!==1||tracks!==1||clusters===0||docType!=="webm")fail();
}
/** Container and encoded-packet validation only; no decoder, transcoding or remote fetching. */
export async function verifyVideoContainer(bytes:Uint8Array,mime:"video/mp4"|"video/webm"){
 if(bytes.byteLength<32||bytes.byteLength>MEDIA_MAX)fail();
 if(mime==="video/mp4")mp4Preflight(bytes);else webmPreflight(bytes);
 const format=mime==="video/mp4"?MP4:WEBM;
 const input=new Input({source:new BufferSource(bytes),formats:[format]});
 try{
  if(await input.getFormat()!==format)fail();
  const tracks=await input.getTracks(),video=tracks.filter(t=>t.isVideoTrack()),audio=tracks.filter(t=>t.isAudioTrack());
  if(video.length!==1||audio.length>1||tracks.length!==video.length+audio.length)fail();
  const track=video[0],codec=await track.getCodec(),width=await track.getCodedWidth(),height=await track.getCodedHeight();
  const displayWidth=await track.getDisplayWidth(),displayHeight=await track.getDisplayHeight();
  if(!codec||!(mime==="video/mp4"?["avc"]:["vp8","vp9","av1"]).includes(codec)||!fits(width,height)||!fits(displayWidth,displayHeight))throw new Error("Use a supported H.264 MP4 or VP8/VP9/AV1 WebM up to 1080p-equivalent.");
  for(const t of audio){
   const c=await t.getCodec(),channels=await t.getNumberOfChannels(),rate=await t.getSampleRate();
   if(!c||!(mime==="video/mp4"?["aac"]:["opus","vorbis"]).includes(c)||!Number.isInteger(channels)||channels<1||channels>2||!Number.isFinite(rate)||rate<8000||rate>48000)throw new Error("Use stereo or mono AAC, Opus or Vorbis audio.");
  }
  let packetBytes=0,videoPackets=0,videoStart=Infinity,videoEnd=-Infinity,end=-Infinity;
  for(const t of tracks){
   const sink=new EncodedPacketSink(t),isVideo=t===track;
   let count=0;
   for await(const packet of sink.packets(undefined,undefined,{skipLiveWait:true})){
    if(++count>(isVideo?MAX_VIDEO_PACKETS:MAX_AUDIO_PACKETS))fail();
    if(!Number.isFinite(packet.timestamp)||!Number.isFinite(packet.duration)||packet.timestamp< -2||packet.duration<0||packet.timestamp+packet.duration>MAX_SECONDS+0.05||packet.byteLength<=0||packet.data.byteLength!==packet.byteLength)fail();
    packetBytes+=packet.byteLength;if(packetBytes>bytes.byteLength)fail();
    end=Math.max(end,packet.timestamp+packet.duration);
    if(isVideo){videoPackets++;videoStart=Math.min(videoStart,packet.timestamp);videoEnd=Math.max(videoEnd,packet.timestamp+packet.duration);}
   }
   if(!count)fail();
   if(isVideo&&!await sink.getFirstKeyPacket({verifyKeyPackets:true,skipLiveWait:true}))fail();
  }
  const videoDuration=videoEnd-videoStart;
  if(!Number.isFinite(end)||end<=0||end>MAX_SECONDS||videoDuration<=0||videoPackets/videoDuration>60.5)throw new Error("Video must be at most 180 seconds and 60 frames per second.");
  return {codec,width,height,displayWidth,displayHeight,durationSeconds:end,videoPackets,audioTracks:audio.length};
 }finally{input.dispose();}
}

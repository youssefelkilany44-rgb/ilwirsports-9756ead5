/** Bounded, non-executable public artwork and browser-frame contract. */
export function artworkPath(path: string): string | null {
 return /^merchant-artwork\/[a-zA-Z0-9-]{1,80}\.(jpg|jpeg|png|webp)$/.test(path) ? path : null;
}
export function artworkMime(bytes: Uint8Array): string | null {
 const starts = (signature:number[]) => signature.every((b,i)=>bytes[i]===b);
 if(starts([255,216,255])) return "image/jpeg";
 if(starts([137,80,78,71,13,10,26,10])) return "image/png";
 if(starts([82,73,70,70]) && [87,69,66,80].every((b,i)=>bytes[i+8]===b))return "image/webp";
 return null;
}
export function frameTimestamp(seconds:number,duration:number):number {
 if(!Number.isFinite(seconds)||!Number.isFinite(duration)||seconds<0||duration<=0||seconds>=duration)throw new Error("Choose a timestamp from zero to just before the end of the video.");
 return seconds;
}
export function frameDimensions(width:number,height:number) {
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)throw new Error("Video has no decoded image dimensions.");
 const scale=Math.min(1,1600/Math.max(width,height));
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

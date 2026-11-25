import {PhotonImage,SamplingFilter,resize,crop} from "@cf-wasm/photon/others";
import {ensurePhotonRuntime} from "@/lib/photon-runtime.server";
import {rasterSize,rasterGeometry,type MediaTransform} from "./media-raster";
import {artworkMime} from "./merchant-artwork";
export async function decodeRaster(bytes:Uint8Array){
 const size=rasterSize(bytes);
 await ensurePhotonRuntime();
 const img=PhotonImage.new_from_byteslice(bytes);
 if(img.get_width()!==size.width||img.get_height()!==size.height){img.free();throw new Error("Decoded image dimensions do not match the header.");}
 return img;
}
export async function verifyRaster(bytes:Uint8Array){const img=await decodeRaster(bytes);try{return {width:img.get_width(),height:img.get_height()}}finally{img.free()}}
export async function transformRaster(bytes:Uint8Array,d:MediaTransform){
 const src=await decodeRaster(bytes);
 let cropped:PhotonImage|null=null,scaled:PhotonImage|null=null,output:Uint8Array;
 const box=rasterGeometry({width:src.get_width(),height:src.get_height()},d);
 try{
  cropped=d.mode==="crop"?crop(src,box.x1,box.y1,box.x2,box.y2):null;
  const base=cropped??src;
  scaled=resize(base,box.width,box.height,SamplingFilter.Lanczos3);
  output=scaled.get_bytes_webp();
 }finally{scaled?.free();cropped?.free();src.free();}
 if(artworkMime(output)!=="image/webp")throw new Error("Image conversion did not return WebP.");
 const actual=await verifyRaster(output);
 if(actual.width!==box.width||actual.height!==box.height)throw new Error("Image conversion returned unexpected dimensions.");
 return {bytes:output,...actual};
}

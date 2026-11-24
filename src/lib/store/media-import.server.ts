import {detectMediaMime,MEDIA_MAX} from "./media-library";
import {isRasterMime} from "./media-raster";
import {readCappedResponseBody} from "@/lib/capped-response-body.server";

const extension=/\.(?:jpe?g|png|webp)$/i;
/** Deliberately restricted to existing first-party artwork, never arbitrary external hosts. */
export function trustedArtworkUrl(raw:string,storageBase:string|undefined){
 if(!/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9/_.-]+$/.test(raw))throw new Error("Use a direct HTTPS artwork URL without credentials, queries or fragments.");
 const url=new URL(raw);
 const path=url.pathname;
 if(url.href!==raw||path.split("/").some(p=>p==="."||p==="..")||!extension.test(path))throw new Error("Use a direct JPEG, PNG or WebP artwork URL.");
 const store=url.origin==="https://ilwirsports.app"&&path.startsWith("/store/");
 const storage=storageBase&&url.origin===new URL(storageBase).origin&&/^\/storage\/v1\/object\/public\/(?:store-assets|branding|article-images)\//.test(path);
 if(!store&&!storage)throw new Error("Only existing ILWIR public store artwork and configured public artwork buckets can be imported.");
 return url.href;
}
export async function fetchTrustedArtwork(raw:string,storageBase:string|undefined,fetcher:typeof fetch=fetch){
 const url=trustedArtworkUrl(raw,storageBase);
 const response=await fetcher(url,{method:"GET",redirect:"manual",credentials:"omit",signal:AbortSignal.timeout(15000),headers:{accept:"image/jpeg,image/png,image/webp"}});
 const mime=response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
 if(!response.ok||!mime||!isRasterMime(mime)){await response.body?.cancel().catch(()=>undefined);throw new Error("Source is not an accessible supported raster image.");}
 const bytes=await readCappedResponseBody(response,MEDIA_MAX);
 const detected=detectMediaMime(bytes);
 if(detected!==mime||!detected)throw new Error("Source image content type mismatch.");
 return {url,mime:detected,bytes};
}

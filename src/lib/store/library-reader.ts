import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";
import { readForCustomer, type CustomerActorSnapshot } from "@/lib/store/customer-read-scope";

export const READER_MAX_BYTES=32*1024*1024;
export function isReaderPdf(bytes:Uint8Array):boolean {
  return bytes.length>=5&&bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45;
}
export function isReadablePdf(asset:{mime?:unknown;bytes?:unknown}|null|undefined):boolean {
  return asset?.mime==="application/pdf"&&typeof asset.bytes==="number"&&Number.isSafeInteger(asset.bytes)&&asset.bytes>=5&&asset.bytes<=READER_MAX_BYTES;
}
/** Same-origin, actor-epoch-scoped read. No storage URLs or credentials in cache. */
export async function fetchLibraryPdf(options:{
  entitlementId:string;actor:string;revision:number;signal:AbortSignal;
  current:()=>CustomerActorSnapshot;
}):Promise<Uint8Array> {
  if(!isReceiptIdentifier(options.entitlementId))throw new Error("reader_unavailable");
  return readForCustomer({...options,read:async transport=>{
    const token=options.current().session?.access_token;
    if(!token)throw new Error("reader_unavailable");
    const response=await transport.fetch("/api/store/download/"+options.entitlementId+"?intent=read",{
      method:"GET",headers:{Authorization:"Bearer "+token},signal:options.signal,
      cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",
    });
    if(!response.ok||response.headers.get("Content-Type")!=="application/pdf"){
      void response.body?.cancel().catch(()=>undefined);
      throw new Error("reader_unavailable");
    }
    const size=Number(response.headers.get("Content-Length"));
    if(!Number.isSafeInteger(size)||size<5||size>READER_MAX_BYTES||!response.body){
      void response.body?.cancel().catch(()=>undefined);
      throw new Error("reader_unavailable");
    }
    // Bound actual response bytes even if an intermediary lies about length.
    const reader=response.body.getReader(), data=new Uint8Array(size);
    let offset=0;
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if(offset+value.length>size)throw new Error("reader_unavailable");
        data.set(value,offset);offset+=value.length;
      }
    }catch(error){void reader.cancel().catch(()=>undefined);throw error;}
    finally{reader.releaseLock();}
    if(offset!==size||!isReaderPdf(data))throw new Error("reader_unavailable");
    return data;
  }});
}

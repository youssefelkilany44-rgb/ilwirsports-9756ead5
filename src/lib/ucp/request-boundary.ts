/** Shared, fail-closed validation for private shopper-cart handoffs. */
export function isUnexpired(value:unknown,now=Date.now()):boolean {
  if(typeof value!=="string"||!value.trim())return false;
  const expiry=Date.parse(value);
  return Number.isFinite(expiry)&&expiry>now;
}

/** Never put a private cart token on an origin selected by the caller. */
export function shopperCheckoutOrigin(configured:string|undefined,requestUrl:string|undefined):string|null {
  if(!configured||!requestUrl||configured.trim()!==configured)return null;
  try{
    const trusted=new URL(configured),actual=new URL(requestUrl);
    if(trusted.protocol!=="https:"||trusted.username||trusted.password||
      trusted.pathname!=="/"||trusted.search||trusted.hash||
      (configured!==trusted.origin&&configured!==trusted.origin+"/")||
      actual.protocol!=="https:"||actual.username||actual.password||
      actual.origin!==trusted.origin)return null;
    return trusted.origin;
  }catch{return null}
}

export const SHOPPER_BODY_LIMIT=32768;
export const SHOPPER_BODY_TIMEOUT_MS=5000;
export class ShopperBodyError extends Error {
  constructor(public status:400|408|413){super("Invalid shopper request body")}
}

/** Bound bytes before JSON decoding, including chunked requests. */
export async function readShopperBody(request:Request,timeoutMs=SHOPPER_BODY_TIMEOUT_MS):Promise<unknown>{
  const length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>SHOPPER_BODY_LIMIT))
    throw new ShopperBodyError(413);
  if(!request.body)throw new ShopperBodyError(400);
  const reader=request.body.getReader();
  const bytes=new Uint8Array(SHOPPER_BODY_LIMIT);
  let used=0,complete=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>reject(new ShopperBodyError(408)),timeoutMs);
  });
  try{
    while(true){
      const {done,value}=await Promise.race([reader.read(),deadline]);
      if(done){complete=true;break}
      if(value.byteLength>SHOPPER_BODY_LIMIT-used)throw new ShopperBodyError(413);
      bytes.set(value,used);
      used+=value.byteLength;
    }
    try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,used)))}
    catch{throw new ShopperBodyError(400)}
  }finally{
    clearTimeout(timer);
    // Cancel on error without allowing a stalled source to hold the response.
    if(!complete)void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

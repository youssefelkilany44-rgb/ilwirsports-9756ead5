/** Match the installed Supabase Storage SDK's signed PUT protocol, while
 * retaining native browser progress and cancellation. Never trust an arbitrary
 * returned URL with a user's bearer token.
 */
const uuid="[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
export function mediaSignedPutUrl(base:string,path:string,token:string,actor:string){
 if(!new RegExp("^"+uuid+"/"+uuid+"$","i").test(path)||path.split("/")[0]!==actor||!token||token.length>8192)throw new Error("Upload scope does not match the signed-in account.");
 const origin=new URL(base);
 if(origin.protocol!=="https:"||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)throw new Error("Storage configuration is invalid.");
 const url=new URL("/storage/v1/object/upload/sign/store-media-staging/"+path,origin);
 url.searchParams.set("token",token);
 return url.href;
}
export function mediaSignedPut(input:{url:string;file:File;apiKey:string;accessToken:string;onProgress:(p:number)=>void;transfer:{current:XMLHttpRequest|null}}){
 return new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest();input.transfer.current=xhr;
  const finish=(error?:Error)=>{if(input.transfer.current===xhr)input.transfer.current=null;if(error)reject(error);else resolve()};
  xhr.open("PUT",input.url);xhr.timeout=180000;
  xhr.setRequestHeader("apikey",input.apiKey);
  xhr.setRequestHeader("Authorization","Bearer "+input.accessToken);
  xhr.setRequestHeader("x-upsert","false");
  xhr.upload.onprogress=e=>{if(e.lengthComputable)input.onProgress(Math.round(e.loaded/e.total*100))};
  xhr.onload=()=>finish(xhr.status>=200&&xhr.status<300?undefined:new Error("Staging upload failed ("+xhr.status+"). Check the upload job."));
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>finish(new Error("Upload interrupted."));
  const form=new FormData();form.append("cacheControl","0");form.append("",input.file);xhr.send(form);
 });
}

/** Read-only discovery. Never use a best-effort scan as permission to delete. */
export function canonicalMediaReference(raw:unknown):string|null{
 if(typeof raw!=="string")return null;
 try{
  const u=new URL(raw,"https://ilwirsports.app");
  if(u.protocol!=="https:"||u.username||u.password||u.hash)return null;
  const path=decodeURIComponent(u.pathname);
  if(!/^\/storage\/v1\/(?:object|render\/image)\/public\/store-assets\//.test(path)&&!/^\/store\//.test(path))return null;
  // Only derivatives of the same exact public store-assets path are equivalent.
  // Strip recognized transform/version parameters, never arbitrary credentials.
  if([...u.searchParams.keys()].some(k=>!["width","height","quality","resize","format","v"].includes(k)))return null;
  return u.origin+path.replace("/storage/v1/render/image/public/","/storage/v1/object/public/");
 }catch{return null;}
}
export type MediaUsage={surface:string;recordId:string;field:string};
export function locateMediaReferences(value:unknown,target:string,field:string):string[]{
 const out=new Set<string>();
 function walk(v:unknown,path:string,depth:number){
  if(depth>15)return;
  if(typeof v==="string"){
   if(canonicalMediaReference(v)===target)out.add(path);
   // Markdown/image links may embed a public URL among plain text.
   for(const match of v.matchAll(/https:\/\/[^\s<>"'\])]+/g))if(canonicalMediaReference(match[0])===target)out.add(path);
  }else if(Array.isArray(v)){v.forEach((item,i)=>walk(item,path+"["+i+"]",depth+1));}
  else if(v&&typeof v==="object")for(const [k,item] of Object.entries(v))walk(item,path+"."+k,depth+1);
 }
 walk(value,field,0);return [...out];
}

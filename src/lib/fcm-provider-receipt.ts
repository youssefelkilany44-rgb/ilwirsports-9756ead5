/** Safe FCM HTTP-v1 classification. Provider acceptance is not device
 * delivery. Only a structured, target-specific UNREGISTERED response
 * authorizes invalidation; generic INVALID_ARGUMENT may be a bad payload. */
export type FcmOutcome="accepted"|"rejected"|"unknown"|"not_attempted";
export type FcmProviderResult={
 ok:boolean;status:number;messageId?:string;error?:string;invalidToken?:boolean;outcome:FcmOutcome;
};
function record(value:unknown):Record<string,unknown>{
 return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
const FCM_DETAIL="type.googleapis.com/google.firebase.fcm.v1.FcmError";
const KNOWN_CODES=new Set(["UNREGISTERED","INVALID_ARGUMENT","SENDER_ID_MISMATCH","QUOTA_EXCEEDED","UNAVAILABLE","INTERNAL","THIRD_PARTY_AUTH_ERROR","APNS_AUTH_ERROR","UNSPECIFIED_ERROR"]);
export function classifyFcmResponse(status:number,payload:unknown,projectId:string,target:"token"|"topic"):FcmProviderResult{
 const root=record(payload);
 if(status>=200&&status<300){
  const name=root.name;
  if(typeof name==="string"&&name.length<=512&&name.startsWith("projects/"+projectId+"/messages/")&&/^projects\/[A-Za-z0-9_-]+\/messages\/[^\s/]+$/.test(name))
   return {ok:true,status,messageId:name,outcome:"accepted"};
  return {ok:false,status,error:"provider_receipt_unverified",outcome:"unknown"};
 }
 const error=record(root.error);
 const details=Array.isArray(error.details)?error.details.map(record):[];
 const typed=details.filter(d=>d["@type"]===FCM_DETAIL).map(d=>d.errorCode).filter((v):v is string=>typeof v==="string"&&KNOWN_CODES.has(v));
 const codes=[...new Set(typed)];
 const code=codes.length===1?codes[0]:null;
 const invalidToken=target==="token"&&status===404&&error.code===404&&error.status==="NOT_FOUND"&&details.length===1&&code==="UNREGISTERED"&&details[0]["@type"]===FCM_DETAIL;
 return {ok:false,status,error:code?"fcm_"+code.toLowerCase():"fcm_http_"+status,invalidToken,outcome:status>=500||status===0||status===408||status===429?"unknown":"rejected"};
}

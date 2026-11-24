import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {generateKeyPairSync} from "node:crypto";
import {classifyFcmResponse} from "@/lib/fcm-provider-receipt";
const detail=(code:string)=>({"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError",errorCode:code});
const error=(code:string,status=404)=>({error:{code:status,status:status===404?"NOT_FOUND":"INVALID_ARGUMENT",message:"sensitive-provider-token",details:[detail(code)]}});
const project="fixture-project",name="projects/fixture-project/messages/0:123%abcd";
describe("FCM response authority",()=>{
 it("requires real project-bound message id before provider acceptance",()=>{
  expect(classifyFcmResponse(200,{name},project,"token")).toMatchObject({ok:true,outcome:"accepted",messageId:name});
  for(const value of [null,{}, {name:"fake"},{name:"projects/wrong/messages/abc"}])
   expect(classifyFcmResponse(200,value,project,"token")).toMatchObject({ok:false,outcome:"unknown"});
 });
 it("only structured registration-specific rejection permits cleanup",()=>{
  expect(classifyFcmResponse(404,error("UNREGISTERED"),project,"token")).toMatchObject({ok:false,invalidToken:true,outcome:"rejected",error:"fcm_unregistered"});
  for(const [status,value,target] of [[404,error("UNREGISTERED"),"topic"],[404,{}, "token"],[410,error("UNREGISTERED",410),"token"],[400,error("INVALID_ARGUMENT",400),"token"],[400,{error:{message:"UNREGISTERED INVALID_ARGUMENT"}},"token"],[404,{error:{details:[detail("UNREGISTERED"),detail("INVALID_ARGUMENT")]}},"token"]] as const)
   expect(classifyFcmResponse(status,value,project,target)).toMatchObject({ok:false,invalidToken:false});
 });
 it("does not leak raw provider content; transient failures stay uncertain",()=>{
  const result=classifyFcmResponse(503,{error:{message:"sensitive-provider-token",details:[detail("UNAVAILABLE")]}},project,"token");
  expect(result).toMatchObject({outcome:"unknown",error:"fcm_unavailable",invalidToken:false});
  expect(JSON.stringify(result)).not.toContain("sensitive-provider-token");
  for(const status of [408,429])expect(classifyFcmResponse(status,{},project,"token")).toMatchObject({outcome:"unknown",invalidToken:false});
 });
});
describe("actual transport with isolated fetch fixture",()=>{
 const key=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}}).privateKey;
 const fetchMock=vi.fn();
 beforeEach(()=>{vi.resetModules();fetchMock.mockReset();vi.stubGlobal("fetch",fetchMock);vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON",JSON.stringify({client_email:"fixture@example.invalid",private_key:key,project_id:project}));});
 afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
 async function send(response:Response|Error){
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({access_token:"fixture-access",expires_in:3600}),{status:200}));
  if(response instanceof Error)fetchMock.mockRejectedValueOnce(response);else fetchMock.mockResolvedValueOnce(response);
  const {sendFcmMessage}=await import("@/lib/fcm.server");
  return sendFcmMessage({token:"fixture-device",title:"Fixture",body:"No real send"});
 }
 it("rejects malformed target and untrusted OAuth endpoint before network",async()=>{
  const {sendFcmMessage}=await import("@/lib/fcm.server");
  const base={title:"Fixture",body:"No real send"};
  for(const x of [{token:{}},{token:""},{token:"bad token"},{token:"a",topic:"b"},{topic:"bad/topic"}]){
    expect(await sendFcmMessage({...base,...x} as any)).toMatchObject({ok:false,outcome:"not_attempted"});
  }
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON",JSON.stringify({client_email:"fixture@example.invalid",private_key:key,project_id:project,token_uri:"https://example.invalid/token"}));
  expect(await sendFcmMessage({...base,token:"fixture-device"})).toMatchObject({ok:false,outcome:"not_attempted"});
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON",JSON.stringify({client_email:"fixture@example.invalid",private_key:key,project_id:"INVALID_"}));
  expect(await sendFcmMessage({...base,token:"fixture-device"})).toMatchObject({ok:false,outcome:"not_attempted"});
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it("coalesces concurrent OAuth requests, and scopes cache to project identity",async()=>{
  fetchMock.mockImplementation(async (url:string)=>url.includes("oauth2.googleapis.com")?new Response(JSON.stringify({access_token:"fixture-access",expires_in:3600}),{status:200}):new Response(JSON.stringify({name:url.includes("other-project")?"projects/other-project/messages/abc":name}),{status:200}));
  const {sendFcmMessage}=await import("@/lib/fcm.server");
  const args={token:"fixture-device",title:"Fixture",body:"No real send"};
  const r=await Promise.all([sendFcmMessage(args),sendFcmMessage(args)]);
  expect(r.every(x=>x.ok)).toBe(true);
  expect(fetchMock.mock.calls.filter(c=>String(c[0]).includes("oauth2.googleapis.com"))).toHaveLength(1);
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON",JSON.stringify({client_email:"fixture@example.invalid",private_key:key,project_id:"other-project"}));
  expect(await sendFcmMessage(args)).toMatchObject({ok:true,messageId:"projects/other-project/messages/abc"});
  expect(fetchMock.mock.calls.filter(c=>String(c[0]).includes("oauth2.googleapis.com"))).toHaveLength(2);
 });
 it("accepted receipt requires provider name, and uses one request without retry",async()=>{
  expect(await send(new Response(JSON.stringify({name}),{status:200}))).toMatchObject({ok:true,messageId:name,outcome:"accepted"});
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toBe("https://fcm.googleapis.com/v1/projects/fixture-project/messages:send");
 });
 it("missing receipt and malformed body are not provider acceptance",async()=>{
  expect(await send(new Response("not-json",{status:200}))).toMatchObject({ok:false,error:"provider_receipt_unverified",outcome:"unknown"});
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it("network uncertainty never deletes registration or auto retries",async()=>{
  expect(await send(new Error("private provider request details"))).toEqual({ok:false,status:0,error:"provider_outcome_unknown",outcome:"unknown"});
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it("general invalid request does not invalidate an active device",async()=>{
  expect(await send(new Response(JSON.stringify(error("INVALID_ARGUMENT",400)),{status:400}))).toMatchObject({ok:false,invalidToken:false,outcome:"rejected"});
 });
});

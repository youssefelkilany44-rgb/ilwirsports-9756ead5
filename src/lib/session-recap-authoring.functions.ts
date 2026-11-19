/**
 * Spec036 R220 — authenticated, explicitly consented host story editor.
 * The only writer of sessions.recap_text; it never touches article body,
 * moderation, participant rows, XP, QR, payments or the sitemap index flag.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  hostRecapEditAllowed, hostRecapWordCount, validateHostRecap,
} from "@/lib/session-recap-authoring-policy";

const Id = z.object({session_id:z.string().uuid()}).strict();
const Save = z.object({
  session_id:z.string().uuid(),
  text:z.string().max(3700),
  expected_text:z.string().max(3700).nullable(),
  public_consent:z.literal(true),
  retract:z.boolean().default(false),
}).strict();

type DB = {from:(name:string)=>any};
type ErrorCode = "unavailable"|"not_found"|"not_host"|"not_public"|
  "cancelled"|"not_ended"|"conflict"|"empty"|"too_short"|
  "too_long"|"personal_contact"|"html_markup"|"no_public_consent";

async function readHostSession(db:DB,id:string) {
  try {
    const {data,error}=await db.from("sessions")
      .select("id,host_id,visibility,status,end_at,recap_text")
      .eq("id",id).maybeSingle();
    if(error)return {ok:false as const,reason:"unavailable" as const};
    if(!data)return {ok:false as const,reason:"not_found" as const};
    return {ok:true as const,row:data as {
      id:string;host_id:string;visibility:string;status:string;
      end_at:string|null;recap_text:string|null;
    }};
  }catch{return {ok:false as const,reason:"unavailable" as const}}
}

export async function readHostRecapScoped(
  db:DB, userId:string, sessionId:string, now=new Date(),
):Promise<
  {ok:true;text:string|null;words:number}
  |{ok:false;reason:ErrorCode}
>{
  const read=await readHostSession(db,sessionId);
  if(!read.ok)return read;
  const allowed=hostRecapEditAllowed(read.row,userId,now);
  if(!allowed.ok)return allowed;
  const text=read.row.recap_text??null;
  return {ok:true,text,words:hostRecapWordCount(text??"")};
}

export async function saveHostRecapScoped(
  db:DB, userId:string,
  data:{session_id:string;text:string;expected_text:string|null;public_consent:true;retract:boolean},
  now=new Date(),
):Promise<
  {ok:true;words:number;retracted:boolean;auditRecorded:boolean;unchanged?:boolean}
  |{ok:false;reason:ErrorCode}
>{
  const read=await readHostSession(db,data.session_id);
  if(!read.ok)return read;
  const {row}=read;
  const allowed=hostRecapEditAllowed(row,userId,now);
  if(!allowed.ok)return allowed;
  if(row.recap_text!==data.expected_text)return {ok:false,reason:"conflict"};
  const valid=validateHostRecap(data.text,data.public_consent,data.retract);
  if(!valid.ok)return valid;
  if(valid.text===row.recap_text){
    return {ok:true,words:valid.words,retracted:valid.text===null,auditRecorded:true,unchanged:true};
  }
  try {
    // Compare-and-swap protects even two concurrent tabs of the same host.
    // Host, public visibility, non-cancelled status and end time are checked
    // AGAIN on UPDATE (no stale-read privilege or schedule bypass).
    let q=db.from("sessions")
      .update({recap_text:valid.text})
      .eq("id",data.session_id)
      .eq("host_id",userId)
      .eq("visibility","public")
      .eq("status",row.status)
      .lte("end_at",now.toISOString());
    q=row.recap_text===null
      ? q.is("recap_text",null)
      : q.eq("recap_text",row.recap_text);
    const {data:changed,error}=await q.select("id").maybeSingle();
    if(error)return {ok:false,reason:"unavailable"};
    if(!changed)return {ok:false,reason:"conflict"};

    // Never put the authored body in a general session-change audit.
    let auditRecorded=false;
    try {
      const audit=await db.from("session_change_log").insert({
        session_id:data.session_id,
        actor_id:userId,
        field:"recap_text",
        prev_value:row.recap_text ? `${hostRecapWordCount(row.recap_text)} words` : null,
        new_value:valid.text ? `${valid.words} words` : null,
        summary:valid.text ? "Host published an authentic public match recap." :
          "Host retracted their public match recap.",
        priority:"low",
      });
      auditRecorded=!audit?.error;
    }catch{/* recap write remains valid even if optional audit persistence fails */}
    return {ok:true,words:valid.words,retracted:valid.text===null,auditRecorded};
  }catch{
    return {ok:false,reason:"unavailable"};
  }
}

export const getHostSessionRecap = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>Id.parse(v))
  .handler(async({data,context})=>{
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    return readHostRecapScoped(supabaseAdmin as DB,context.userId,data.session_id);
  });

export const saveHostSessionRecap = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>Save.parse(v))
  .handler(async({data,context})=>{
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    return saveHostRecapScoped(supabaseAdmin as DB,context.userId,data);
  });

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";


const outputSchema={profile:z.object({
  id:z.string(),username:z.string().nullable(),display_name:z.string().nullable(),
  avatar_url:z.string().nullable(),city:z.string().nullable(),display_tier:z.string().nullable(),
  is_verified:z.boolean(),onboarded:z.boolean(),
}).strict().nullable()};

export default defineTool({
  name:"get_my_profile",
  title:"Get my ILWIR profile",
  description:"Return the signed-in ILWIR user's own profile (username, display name, city, tier, verification).",
  inputSchema:{},outputSchema,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(_input,ctx)=>{
    const uid=ctx.getUserId();
    if(!ctx.isAuthenticated()||!uid)return errorResult("Not authenticated","unauthenticated");
    const supabase=supabaseForUser(ctx);
    const {data,error}=await supabase.from("profiles")
      .select("id, username, display_name, avatar_url, city, display_tier, is_verified, onboarded")
      .eq("id",uid).maybeSingle();
    if(error)return errorResult("Could not load your profile.","profile_read_failed");
    if(data&&data.id!==uid)return errorResult("Profile ownership could not be verified.","backend_contract_error");
    const {data:tierData,error:tierError}=await supabase.rpc("get_active_membership_tier",{_user_id:uid});
    if(tierError)return errorResult("Could not load your membership tier.","profile_read_failed");
    const parsed=z.object(outputSchema).strict().safeParse({profile:data?{...data,display_tier:tierData??null}:null});
    if(!parsed.success)return errorResult("Could not verify the profile response.","backend_contract_error");
    // Preserve the existing text-only profile projection for older clients.
    return {content:[{type:"text" as const,text:JSON.stringify(parsed.data.profile)}],structuredContent:parsed.data};
  },
});

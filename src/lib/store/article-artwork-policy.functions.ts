import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
import {articleArtworkIdSchema,articleArtworkPolicySchema} from "./article-artwork-policy";
export const readArticleArtworkPolicyFn=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>articleArtworkIdSchema.parse(d)).handler(async({context,data})=>(await import("./article-artwork-policy.server")).getArticleArtworkPolicy(context.userId,data.id));
export const previewArticleArtworkPolicyFn=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>articleArtworkPolicySchema.parse(d)).handler(async({context,data})=>(await import("./article-artwork-policy.server")).previewArticleArtworkPolicy(context.userId,data));
export const confirmArticleArtworkPolicyFn=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({request:articleArtworkPolicySchema,token:z.string().max(512)}).strict().parse(d)).handler(async({context,data})=>(await import("./article-artwork-policy.server")).confirmArticleArtworkPolicy(context.userId,data.request,data.token));

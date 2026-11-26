/**
 * Browser handoff for agent-created carts. This only reads an opaque token-
 * scoped guest basket, not an authenticated order, payment or customer record.
 * The existing guest checkout quotes and creates orders through its unchanged
 * server-side commerce + HitPay flow.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { isUnexpired } from "./request-boundary";

export const readUcpGuestCart = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    cart_id: z.string().uuid(), cart_token: z.string().uuid(),
  }).strict().parse(input))
  .handler(async ({data}) => {
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    // Web Crypto is available on the hosted worker and does not bundle Node
    // primitives into this client-reachable server-function module.
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data.cart_token));
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    const {data:cart,error}=await (supabaseAdmin as any).from("ucp_agent_carts")
      .select("lines,status,expires_at,shipping_country").eq("id",data.cart_id)
      .eq("token_hash",hash).maybeSingle();
    if(error)throw new Error("Agent cart unavailable. Try again later.");
    if(!cart||cart.status!=="active"||!isUnexpired(cart.expires_at))
      throw new Error("This agent cart is unavailable or has expired.");
    const lines=z.array(z.object({
      variant_id:z.string().uuid(),quantity:z.number().int().min(1).max(20),
    }).strict()).min(1).max(20).refine(xs=>new Set(xs.map(x=>x.variant_id)).size===xs.length,"duplicate variant").parse(cart.lines);
    const shipping_country=z.string().min(2).max(80).parse(cart.shipping_country);
    return {items:lines,shipping_country};
  });

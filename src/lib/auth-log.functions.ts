/**
 * auth-log.functions — minimal server-side observability for auth events.
 *
 * Logs sign-in/sign-up/OTP/magic-link failures and rate-limit responses so
 * admins can spot abuse spikes without standing up a second rate-limiter.
 * Supabase Auth is the source of truth for actual throttling — this just
 * gives us a queryable history.
 *
 * Safe to call from anywhere on the client; fire-and-forget (no throw).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRequestIP, getRequestHeader } from "@tanstack/react-start/server";

const EventSchema = z.object({
  event: z.enum([
    "signin_failed",
    "signup_failed",
    "magic_link_failed",
    "magic_link_requested",
    "resend_failed",
    "rate_limited",
  ]),
  email: z.string().email().max(320).optional(),
  error_code: z.string().max(64).optional(),
  error_message: z.string().max(500).optional(),
});

export const logAuthEvent = createServerFn({ method: "POST" })
  .inputValidator((input) => EventSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const ip = (() => {
        try {
          return getRequestIP({ xForwardedFor: true }) ?? null;
        } catch {
          return null;
        }
      })();
      const userAgent = (() => {
        try {
          return getRequestHeader("user-agent") ?? null;
        } catch {
          return null;
        }
      })();
      await supabaseAdmin.from("auth_event_log").insert({
        event: data.event,
        email: data.email ?? null,
        error_code: data.error_code ?? null,
        error_message: data.error_message ?? null,
        ip,
        user_agent: userAgent?.slice(0, 500) ?? null,
      });
    } catch (err) {
      // Best-effort logging — never throw to the caller.
      console.warn("logAuthEvent insert failed", err);
    }
    return { ok: true as const };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequestIP } from "@tanstack/react-start/server";

/**
 * Server-side verification of a Cloudflare Turnstile token.
 * Called before any sensitive auth action (sign-in, sign-up, OTP request).
 * Returns { ok: true } on success or { ok: false, reason } with a safe message.
 */
export const verifyTurnstile = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        token: z.string().min(10).max(2048),
        action: z.string().max(64).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      console.error("TURNSTILE_SECRET_KEY not configured");
      return { ok: false as const, reason: "captcha_not_configured" };
    }

    let remoteip: string | undefined;
    try {
      remoteip = getRequestIP({ xForwardedFor: true }) ?? undefined;
    } catch {
      remoteip = undefined;
    }

    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", data.token);
    if (remoteip) body.set("remoteip", remoteip);

    try {
      const res = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        { method: "POST", body },
      );
      const json = (await res.json()) as {
        success: boolean;
        "error-codes"?: string[];
        action?: string;
      };
      if (!json.success) {
        console.warn("Turnstile verify failed", json["error-codes"]);
        return { ok: false as const, reason: "captcha_invalid" };
      }
      if (data.action && json.action && json.action !== data.action) {
        return { ok: false as const, reason: "captcha_action_mismatch" };
      }
      return { ok: true as const };
    } catch (err) {
      console.error("Turnstile network error", err);
      return { ok: false as const, reason: "captcha_network_error" };
    }
  });

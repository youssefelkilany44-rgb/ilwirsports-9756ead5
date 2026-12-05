/**
 * 14-day reward reminder EMAIL. Marketing: only users with an opted-in
 * marketing_email_consent row are mailed (deliverMarketingEmail enforces it).
 * Selection and bookkeeping live in free_reward_14d_due_v1 / _mark_sent_v1.
 */
import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { escapeCampaignHtml } from "@/lib/email/campaign-link-policy";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import {
  signUnsubscribeToken,
  unsubscribeUrlFor,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";
import {
  deliverMarketingEmail,
  marketingFooter,
  type MarketingLedger,
} from "@/lib/email/marketing-send";
import {
  fetchRewardShowcase,
  type RewardShowcase,
} from "@/lib/store/reward-showcase.server";

const ORIGIN = "https://ilwirsports.app";

export type DueGrant = {
  grant_id: string;
  user_id: string;
  percent: number;
  code: string;
  expires_at: string;
  issued_targets: unknown;
  cycle: number;
};

/** Stable uuid per (grant, cycle): the ledger allows one mail per campaign+user. */
export function reminderCampaignId(grantId: string, cycle: number): string {
  const h = createHash("sha256").update(`free-reward-14d:${grantId}:${cycle}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function buildReminderMessage(
  g: Pick<DueGrant, "percent" | "code" | "expires_at">,
  showcase: RewardShowcase,
  footer: { html: string; text: string },
) {
  const exp = new Date(g.expires_at).toLocaleDateString("en-MY", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur",
  });
  const subject = `Your ${g.percent}% ILWIR reward code is still waiting`;
  const featured = showcase.featured;
  const lines = featured.map((p) => `${p.name}: ${ORIGIN}/product/${p.slug}`);
  const gold = "#d4af37";
  // Photo cards: recently updated paid products with gold framing. Power-ups
  // get NO photos (owner rule): at most a text mention below the cards.
  const cards = featured
    .map(
      (p) =>
        `<tr><td style="padding:0 0 18px"><a href="${ORIGIN}/product/${encodeURIComponent(p.slug)}" style="text-decoration:none"><img src="${escapeCampaignHtml(p.imageUrl)}" alt="${escapeCampaignHtml(p.alt)}" width="496" style="display:block;width:100%;max-width:496px;height:auto;border:1px solid rgba(212,175,55,0.55);border-radius:4px" /><span style="display:block;padding:10px 2px 0;font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#faf5e6">${escapeCampaignHtml(p.name)}</span></a></td></tr>`,
    )
    .join("");
  const powerUpNote = showcase.powerUpNames.length
    ? `<p style="margin:0 0 22px;font-size:14px;line-height:1.7;color:rgba(233,226,208,0.75)">Your code also applies to XP power-ups: ${escapeCampaignHtml(showcase.powerUpNames.join(", "))}.</p>`
    : "";
  const showcaseHtml = featured.length
    ? `<hr style="height:2px;border:none;margin:0 0 18px;background:linear-gradient(90deg,#050505,#f0d78c,#d4af37,#f0d78c,#050505);background-size:200% 100%;animation:ilwir-sheen 6s linear infinite" /><p style="margin:0 0 12px;font-size:10px;letter-spacing:0.28em;color:${gold};font-weight:700;text-transform:uppercase">Use it on the latest drop</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px">${cards}</table>${powerUpNote}`
    : powerUpNote;
  // Email-safe CSS only (no JS): a slow sheen on the gold hairline. Clients
  // without keyframe support show the static gradient.
  const head = `<style>@keyframes ilwir-sheen{0%{background-position:200% 0}100%{background-position:-200% 0}}</style>`;
  const html = `${head}<div style="background:#050505;padding:32px 12px;font-family:-apple-system,'SF Pro Display',Inter,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#0c0b09;border:1px solid rgba(212,175,55,0.38);padding:40px 32px;color:#e9e2d0"><p style="margin:0;text-align:center;font-size:13px;letter-spacing:0.42em;color:${gold};font-weight:700">ILWIR</p><p style="margin:0 0 28px;text-align:center;font-size:10px;letter-spacing:0.4em;color:${gold};font-weight:700">SPORTS</p><p style="margin:0 0 14px;font-size:10px;letter-spacing:0.28em;color:${gold};font-weight:700;text-transform:uppercase">Your reward is waiting</p><h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.2;color:#faf5e6;font-weight:700">${g.percent}% off your first paid purchase</h1><p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:rgba(233,226,208,0.8)">Your personal code is still unused. Enter it in the reward box at checkout.</p><p style="margin:0 0 16px;padding:14px 16px;border:1px dashed rgba(212,175,55,0.6);text-align:center;font-family:Menlo,Consolas,monospace;font-size:15px;letter-spacing:0.06em;color:#f0d78c;word-break:break-all">${escapeCampaignHtml(g.code)}</p><p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:rgba(233,226,208,0.7)">Valid until ${escapeCampaignHtml(exp)}. First paid order only.</p>${showcaseHtml}<p style="margin:0"><a href="${ORIGIN}/store" style="display:inline-block;background:linear-gradient(135deg,#f0d78c,#d4af37 55%,#b8902a);background-color:#d4af37;color:#14100a;font-weight:700;font-size:14px;letter-spacing:0.06em;text-transform:uppercase;padding:14px 26px;text-decoration:none;border-radius:2px">Open the store</a></p><div style="margin-top:28px;font-size:11px;line-height:1.6;color:rgba(200,190,165,0.55)">${footer.html}</div></div></div>`;
  const text = `${g.percent}% off your first ILWIR purchase\n\nYour personal code: ${g.code}\nValid until ${exp}. First paid order only.\n${lines.length ? "\nYou can use it on:\n" + lines.join("\n") + "\n" : ""}${showcase.powerUpNames.length ? "\nAlso applies to XP power-ups: " + showcase.powerUpNames.join(", ") + "\n" : ""}\nStore: ${ORIGIN}/store\n\n${footer.text}`;
  return { subject, html, text };
}

const ledger: MarketingLedger = {
  async claim({ campaignId, userId }) {
    const { error } = await supabaseAdmin
      .from("marketing_email_deliveries")
      .insert({ campaign_id: campaignId, user_id: userId, status: "queued" });
    if (!error) return "claimed";
    if (error.code === "23505") return "duplicate";
    throw new Error(`ledger_claim_failed:${error.code ?? "unknown"}`);
  },
  async settle({ campaignId, userId, status, providerMessageId, errorCode }) {
    await supabaseAdmin
      .from("marketing_email_deliveries")
      .update({ status, provider_message_id: providerMessageId ?? null, error_code: errorCode ?? null })
      .eq("campaign_id", campaignId).eq("user_id", userId).eq("status", "queued");
  },
};



export async function runFreeReward14dEmailLoop(limit = 50) {
  const out = { due: 0, sent: 0, skipped_no_consent: 0, failed: 0 };
  if (!process.env.LOVABLE_API_KEY || (process.env.SIGNED_ACTION_SECRET ?? "").length < 32)
    return { ...out, state: "provider_unavailable" as const };
  const { marketingTransport } = await import("@/lib/email/marketing-transport.server");
  const { data, error } = await supabaseAdmin.rpc("free_reward_14d_due_v1" as never, { p_limit: limit } as never);
  if (error) throw new Error(`due_unavailable:${error.code ?? "unknown"}`);
  const due = (data ?? []) as DueGrant[];
  out.due = due.length;
  const dict = DOMAIN_DICTIONARIES.en as Record<string, string>;
  for (const g of due) {
    try {
      const { data: consent } = await supabaseAdmin
        .from("marketing_email_consent").select("user_id, opted_in, opted_in_at, unsubscribed_at")
        .eq("user_id", g.user_id).maybeSingle();
      const u = await supabaseAdmin.auth.admin.getUserById(g.user_id);
      const email = u.data.user?.email_confirmed_at ? u.data.user.email : null;
      if (!email) { out.failed += 1; continue; }
      const token = await signUnsubscribeToken({ userId: g.user_id, secret: process.env.SIGNED_ACTION_SECRET, nowMs: Date.now() });
      const unsubscribeUrl = unsubscribeUrlFor(ORIGIN, token);
      const footer = marketingFooter({
        labels: { why: dict["marketing.footer.why"], unsubscribe: dict["marketing.footer.unsubscribe"] },
        unsubscribeUrl,
      });
      const msg = buildReminderMessage(g, await fetchRewardShowcase(3), footer);
      const r = await deliverMarketingEmail({
        campaignId: reminderCampaignId(g.grant_id, g.cycle), userId: g.user_id, recipientEmail: email,
        ...msg, unsubscribeToken: token, unsubscribeUrl,
        consent: (consent as MarketingConsentRow | null) ?? null, ledger, transport: marketingTransport,
      });
      if (r.sent) {
        out.sent += 1;
        await supabaseAdmin.rpc("free_reward_14d_mark_sent_v1" as never, { p_grant: g.grant_id, p_cycle: g.cycle } as never);
      } else if (r.reason === "not_opted_in") out.skipped_no_consent += 1;
      else if (r.reason === "already_sent")
        await supabaseAdmin.rpc("free_reward_14d_mark_sent_v1" as never, { p_grant: g.grant_id, p_cycle: g.cycle } as never);
      else out.failed += 1;
    } catch { out.failed += 1; }
  }
  return { ...out, state: "ok" as const };
}

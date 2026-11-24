import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";

const PROD = "https://ilwirsports.app";
const feedStatus=z.object({
  production:z.object({google:z.string().url(),meta:z.string().url(),tiktok:z.string().url()}),
  counts:z.object({included:z.number().int().nonnegative(),skipped:z.number().int().nonnegative()}),
  skipped_reasons:z.record(z.number().int().nonnegative()),
  counts_complete:z.literal(false),
  provider_verified:z.literal(false),
  note:z.string(),
});
const fixedReasons=new Set(["missing slug/title","inactive or unpublished product","no image","main image must be valid HTTPS URL","inactive or deleted variant","zero or missing price","no variants","no variants with verified stock"]);
function safeReason(value:unknown):string {
  if(typeof value!=="string"||value.length>160)return "unknown";
  if(fixedReasons.has(value))return value;
  if(/^non-shippable product_kind \((digital_download|external_link|power_up|unknown)\) excluded from merchant feed$/.test(value))return value;
  if(/^main image resolution below 4:5 1200x1500px \(\d{1,8}x\d{1,8}\)$/.test(value))return value;
  if(/^main image aspect ratio \(\d{1,8}\.\d{2}\) must be 4:5 \(0\.80\)$/.test(value))return value;
  return "unknown";
}

export default defineTool({
  name: "admin_get_channel_feed_status",
  title: "Admin: channel feed status",
  description:
    "Admin or store manager. Canonical Google/Meta/TikTok feed URLs + included/skipped counts and reason breakdown.",
  inputSchema: {},
  outputSchema:{feed_status:feedStatus},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    // 025 S014: reading whether a feed delivered is day-to-day store work.
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    try {
      const { loadFeedItems } = await import("@/lib/store-feed.server");
      const feed = await loadFeedItems();
      if (feed.error||!Array.isArray(feed.items)||!Array.isArray(feed.skipped)) return errorResult("Could not load feed status", "feed_failed");
      const reasons: Record<string, number> = Object.create(null);
      for (const s of (feed.skipped ?? [])) {
        const r = safeReason(s.reason);
        reasons[r] = (reasons[r] ?? 0) + 1;
      }
      const payload=feedStatus.safeParse({
          // Must match the served routes (src/routes/api.public.store-feed.*);
          // /api/public/feeds/* returns 404 and was handed to merchants.
          production: {
            google: `${PROD}/api/public/store-feed/google.xml`,
            meta: `${PROD}/api/public/store-feed/meta.csv`,
            tiktok: `${PROD}/api/public/store-feed/tiktok.csv`,
          },
          counts: { included: feed.items.length, skipped: (feed.skipped ?? []).length },
          skipped_reasons: reasons,
          counts_complete:false,
          provider_verified:false,
          note:"Bounded local catalog snapshot only; configured URLs and counts do not establish provider delivery or acceptance.",
        });
      if(!payload.success)return errorResult("Could not validate feed status","feed_failed");
      return jsonResult(payload.data,"feed_status");
    } catch {
      return errorResult("Could not load feed status", "feed_failed");
    }
  },
});

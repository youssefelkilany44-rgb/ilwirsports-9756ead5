import { defineTool } from "@lovable.dev/mcp-js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_set_store_duitnow_qr";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const rawInputShape = {
  image_url: z.string().url().max(2048).refine((u) => /^https:\/\//i.test(u), "Use an https URL"),
  account_name_override: z.string().trim().min(1).max(120).optional(),
  confirm_token: z.string().max(512).optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: set store DuitNow QR (preview & confirm)",
  description:
    "Admin only. Two-step upload and verification of the official ILWIR Store DuitNow QR code. Fetches via SSRF guard, verifies EMVCo Malaysia DuitNow standard via verifyPaymentQrBytes, decodes merchant name, and updates hitpay_settings with history and audit logging upon confirmation.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const sb = supabaseServiceRole();

    // 1. SSRF check
    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(val.image_url);
    } catch {
      return errorResult(
        "Image URL cannot be fetched safely — provide a public HTTPS URL from a trusted host",
        "url_blocked",
      );
    }

    // 2. Fetch image bytes with 5 MB cap
    let bytes: Uint8Array;
    let contentType: string;
    try {
      const res = await fetch(val.image_url, {
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: { Accept: "image/png,image/jpeg,image/webp" },
      });
      if (!res.ok) {
        return errorResult(
          `Image unreachable (HTTP ${res.status}) — check URL accessibility`,
          "fetch_failed",
        );
      }
      const len = Number(res.headers.get("content-length") ?? 0);
      if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) {
        return errorResult("Image exceeds maximum 5 MB size limit — upload a smaller image", "image_too_large");
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_IMAGE_BYTES) {
        return errorResult("Image exceeds maximum 5 MB size limit — upload a smaller image", "image_too_large");
      }
      bytes = new Uint8Array(buf);
      contentType = res.headers.get("content-type") || "image/png";
    } catch (fetchErr: any) {
      return errorResult(
        `Could not download QR image: ${fetchErr?.message || "network error"} — check URL`,
        "fetch_failed",
      );
    }

    // 3. Verify EMVCo Malaysia DuitNow QR
    const { verifyPaymentQrBytes } = await import("@/lib/payment-qr-verify.server");
    const verifyResult = await verifyPaymentQrBytes(bytes);
    if (!verifyResult.ok) {
      return errorResult(
        `${verifyResult.reason} — upload a clear, uncropped DuitNow QR`,
        "duitnow_qr_invalid",
      );
    }

    if (verifyResult.parsed.kind !== "emvco" || !verifyResult.parsed.isDuitNow) {
      return errorResult(
        "QR is not a valid Malaysia DuitNow EMVCo QR — upload a clear, uncropped DuitNow QR",
        "duitnow_qr_invalid",
      );
    }

    const emvcoPayload = verifyResult.parsed;
    const merchantName = emvcoPayload.merchantName?.trim() || null;
    const accountName = val.account_name_override?.trim() || merchantName;
    if (!accountName) {
      return errorResult(
        "QR did not expose a merchant name (Tag 59) — pass account_name_override with the verified account holder name",
        "missing_account_name",
      );
    }
    const diff_hash = createHash("sha256").update(bytes).digest("hex");
    const checks = {
      is_duitnow: emvcoPayload.isDuitNow,
      is_emvco: true,
      format_label: verifyResult.label,
      merchant_name: merchantName,
    };

    const previewState = {
      action: "set_store_duitnow_qr" as const,
      diff_hash,
      merchant_name: merchantName,
      account_name: accountName,
      image_url: val.image_url,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    // Preview step
    if (!val.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: diff_hash,
        fingerprint,
      });
      return jsonResult(
        {
          mode: "preview",
          merchant_name: merchantName,
          account_name: accountName,
          checks,
          diff_hash,
          confirm_token,
          next: `DuitNow QR verified. Call ${TOOL_NAME} again with identical inputs and confirm_token to apply to the store.`,
        },
        "duitnow_qr_preview",
      );
    }

    // Execution step: redeem confirm token
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: val.confirm_token, target: diff_hash, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(`Token expired or used — request a new plan (${redeemed.code})`, redeemed.code);
    }

    // Upload verified image to storage
    const ext = /jpeg|jpg/i.test(contentType) ? "jpg" : /webp/i.test(contentType) ? "webp" : "png";
    const storagePath = `store-duitnow/${Date.now()}-${diff_hash.slice(0, 12)}.${ext}`;
    const { error: upErr } = await sb.storage.from("manual-payments").upload(storagePath, bytes, {
      contentType: `image/${ext}`,
      upsert: true,
    });
    if (upErr) {
      return errorResult(
        `Failed to store verified QR image: ${upErr.message} — retry once`,
        "storage_failed",
      );
    }

    const { data: signedData } = await sb.storage
      .from("manual-payments")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 5);
    const finalQrUrl = signedData?.signedUrl ?? storagePath;
    const nowIso = new Date().toISOString();

    // Update singleton hitpay_settings row
    const { data: singleton } = await sb
      .from("hitpay_settings")
      .select("id")
      .limit(1)
      .maybeSingle();
    if (!singleton?.id) {
      return errorResult(
        "hitpay_settings singleton row is missing — initialize payment settings first",
        "settings_missing",
      );
    }

    const fullPayload: Record<string, unknown> = {
      duitnow_qr_image_url: finalQrUrl,
      duitnow_account_name: accountName,
      duitnow_qr_merchant_name: merchantName,
      duitnow_qr_verified_at: nowIso,
      updated_at: nowIso,
    };

    let { error: updateErr } = await sb
      .from("hitpay_settings")
      .update(fullPayload as any)
      .eq("id", singleton.id);

    if (updateErr && (updateErr.code === "42703" || updateErr.message.includes("column"))) {
      // Fallback pre-M4 without new columns
      const legacyPayload = {
        duitnow_qr_image_url: finalQrUrl,
        duitnow_account_name: accountName,
        updated_at: nowIso,
      };
      const { error: legErr } = await sb
        .from("hitpay_settings")
        .update(legacyPayload as any)
        .eq("id", singleton.id);
      if (legErr) updateErr = legErr;
      else updateErr = null;
    }

    if (updateErr) {
      return errorResult(
        `Failed to update hitpay_settings: ${updateErr.message} — retry once`,
        "settings_update_failed",
      );
    }

    // Insert into store_duitnow_qr_history (pre-M4 safe)
    try {
      await sb.from("store_duitnow_qr_history").insert({
        image_path: storagePath,
        merchant_name: merchantName,
        verify_result: checks,
        uploaded_by: guard.userId,
        activated_at: nowIso,
      });
    } catch (histErr: any) {
      console.warn("[admin_set_store_duitnow_qr] history table write skipped:", histErr?.message);
    }

    // Log to store_audit_log
    try {
      await sb.from("store_audit_log").insert({
        action: "payment.duitnow_qr_uploaded",
        actor: guard.userId,
        entity: "hitpay_settings",
        after: {
          image_path: storagePath,
          merchant_name: merchantName,
          account_name: accountName,
          verified_at: nowIso,
        },
      });
    } catch (auditErr: any) {
      console.warn("[admin_set_store_duitnow_qr] audit log write skipped:", auditErr?.message);
    }

    return jsonResult(
      {
        ok: true,
        merchant_name: merchantName,
        account_name: accountName,
        duitnow_qr_image_url: finalQrUrl,
        verified_at: nowIso,
        checks,
      },
      "store_duitnow_qr_result",
    );
  },
});

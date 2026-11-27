import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import {
  cancelResponseBodyQuietly,
  readCappedResponseBody,
  ResponseBodyTooLargeError,
} from "@/lib/capped-response-body.server";

const TOOL_NAME = "admin_set_store_duitnow_qr";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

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

    // Do not fetch, issue or redeem a token, upload or mutate settings without verified authority.
    try {
      const { assertPaymentSettingsWriteAuthority } = await import("@/lib/store/payment-configuration.server");
      await assertPaymentSettingsWriteAuthority(guard.userId);
    } catch {
      return errorResult("Payment configuration authority is unavailable; changes are disabled until required migrations are verified.", "payment_authority_unavailable");
    }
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
    try {
      const res = await fetch(val.image_url, {
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: { Accept: "image/png,image/jpeg,image/webp" },
      });
      if (!res.ok) {
        await cancelResponseBodyQuietly(res.body);
        return errorResult(
          `Image unreachable (HTTP ${res.status}) — check URL accessibility`,
          "fetch_failed",
        );
      }
      bytes = await readCappedResponseBody(res, MAX_IMAGE_BYTES);
    } catch (fetchErr: any) {
      if (fetchErr instanceof ResponseBodyTooLargeError) {
        return errorResult("Image exceeds maximum 5 MB size limit — upload a smaller image", "image_too_large");
      }
      return errorResult(
        `Could not download QR image: ${fetchErr?.message || "network error"} — check URL`,
        "fetch_failed",
      );
    }

    // 3. Verify EMVCo Malaysia DuitNow QR
    const { isMalaysiaMyrEmvQr, verifyPaymentQrBytes } = await import("@/lib/payment-qr-verify.server");
    const verifyResult = await verifyPaymentQrBytes(bytes);
    if (!verifyResult.ok) {
      return errorResult(
        `${verifyResult.reason} — upload a clear, uncropped DuitNow QR`,
        "duitnow_qr_invalid",
      );
    }

    if (!isMalaysiaMyrEmvQr(verifyResult.parsed) || !verifyResult.parsed.isDuitNow) {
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
    const diff_hash = await sha256Hex(bytes);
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
    const ext = verifyResult.format === "jpeg" ? "jpg" : verifyResult.format;
    const storagePath = `store-duitnow/${Date.now()}-${diff_hash.slice(0, 12)}.${ext}`;
    const { error: upErr } = await sb.storage.from("manual-payments").upload(storagePath, bytes, {
      contentType: verifyResult.format === "jpeg" ? "image/jpeg" : `image/${verifyResult.format}`,
      upsert: true,
    });
    if (upErr) {
      return errorResult(
        `Failed to store verified QR image: ${upErr.message} — retry once`,
        "storage_failed",
      );
    }

    const { data: signedData, error: signErr } = await sb.storage
      .from("manual-payments")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 5);
    if (signErr || !signedData?.signedUrl) {
      return errorResult(
        "The verified QR could not be signed. Request a new preview and try again.",
        "storage_failed",
      );
    }
    const finalQrUrl = signedData.signedUrl;
    const rawHash = await sha256Hex(new TextEncoder().encode(verifyResult.raw));
    const qrMutations = sb as unknown as {
      rpc(name: string, params: Record<string, unknown>): Promise<{
        data: { ok?: boolean; verified_at?: string } | null;
        error: unknown;
      }>;
    };
    const { data: result, error: updateErr } = await qrMutations.rpc("admin_activate_store_duitnow_qr", {
      p_actor: guard.userId,
      p_url: finalQrUrl,
      p_file_path: storagePath,
      p_merchant_name: merchantName,
      p_account_name: accountName,
      p_verify_result: { ...checks, emv_sha256: rawHash },
      p_history_id: null,
    });
    if (updateErr || !result?.ok) {
      return errorResult(
        "Could not confirm QR activation. Reload payment settings before requesting a new preview.",
        "settings_update_failed",
      );
    }

    return jsonResult(
      {
        ok: true,
        merchant_name: merchantName,
        account_name: accountName,
        duitnow_qr_image_url: finalQrUrl,
        verified_at: result.verified_at,
        checks,
      },
      "store_duitnow_qr_result",
    );
  },
});

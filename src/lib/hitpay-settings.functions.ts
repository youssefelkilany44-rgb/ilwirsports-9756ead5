/**
 * Spec 028 T010 / T016 / T103 · Server functions for HitPay & multi-rail payment orchestration
 * + Store DuitNow QR Studio (upload preview -> confirm -> restore -> remove).
 *
 * Every input uses Zod `.strict()` and maps unknown/invalid inputs to `[invalid_input]`.
 * Every action enforces `assertAdmin` before touching Vault or settings tables.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { probeHitpayLiveKey, supabaseRuntimeDb } from "@/lib/hitpay-runtime.server";
import type { HitpayEnv } from "@/lib/hitpay-mode";
import { verifyPaymentQrBytes } from "@/lib/payment-qr-verify.server";
import {
  getHitpayAdminView,
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HitpayAdminError,
  setHitpayMode,
  setHitpaySecret,
  updateDomainRule,
  updatePaymentRail,
  updateWhatsAppDuitNowSettings,
  type HitpaySettingsDeps,
  type HitpayWebhookDeliveryRow,
} from "@/lib/hitpay-settings.server";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type PaymentDomain,
  type PaymentRail,
  type StoreDuitNowQrChecks,
  type StoreDuitNowQrHistoryItem,
  type StoreDuitNowQrPreviewResult,
} from "@/lib/hitpay-settings.types";

const STORE_QR_BUCKET = "manual-payments";
const STORE_QR_PREFIX = "store-duitnow-qr/";
const MAX_QR_IMAGE_BYTES = 5 * 1024 * 1024;
const FIVE_YEARS_SECONDS = 60 * 60 * 24 * 365 * 5;

function strictParse<T>(schema: z.ZodType<T>, input: unknown): T {
  const res = schema.safeParse(input ?? {});
  if (!res.success) {
    const issue = res.error.issues[0];
    const detail = issue ? `${issue.path.join(".") || "input"}: ${issue.message}` : "invalid fields";
    throw new Error(`[invalid_input] Invalid request (${detail}) — check field names and values.`);
  }
  return res.data;
}

async function logAdminPaymentAudit(
  actorId: string,
  action: string,
  resourceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: actorId,
      action,
      resource_type: "hitpay_settings",
      resource_id: resourceId,
      metadata,
    } as never);
  } catch {
    // Non-fatal fallback if audit write encounters transient error after main RPC already audited.
  }
}

async function loadDuitNowQrHistory(): Promise<StoreDuitNowQrHistoryItem[]> {
  const { data, error } = await (supabaseAdmin as any)
    .from("store_duitnow_qr_history")
    .select("id, image_path, merchant_name, uploaded_by, created_at, activated_at, deactivated_at")
    .order("created_at", { ascending: false })
    .limit(15);

  if (error || !Array.isArray(data)) {
    // Table arrives in M4 (20261101093000); return empty list gracefully before migration apply.
    return [];
  }

  return Promise.all(
    data.map(async (row: Record<string, unknown>) => {
      const imagePath = String(row.image_path ?? "");
      let signedUrl: string | null = null;
      if (imagePath) {
        const { data: signed } = await supabaseAdmin.storage
          .from(STORE_QR_BUCKET)
          .createSignedUrl(imagePath, 60 * 60);
        signedUrl = signed?.signedUrl ?? null;
      }
      const activatedAt = typeof row.activated_at === "string" ? row.activated_at : null;
      const deactivatedAt = typeof row.deactivated_at === "string" ? row.deactivated_at : null;
      return {
        id: String(row.id),
        image_path: imagePath,
        qr_image_url: signedUrl,
        merchant_name: typeof row.merchant_name === "string" ? row.merchant_name : null,
        uploaded_by: typeof row.uploaded_by === "string" ? row.uploaded_by : null,
        created_at: String(row.created_at ?? new Date().toISOString()),
        activated_at: activatedAt,
        deactivated_at: deactivatedAt,
        active: Boolean(activatedAt && !deactivatedAt),
      };
    }),
  );
}

function serverDeps(): HitpaySettingsDeps {
  return {
    env: process.env as HitpayEnv,
    assertAdmin,
    db: supabaseRuntimeDb(),
    async selectRecentWebhookDeliveries(limit) {
      const { data, error } = await supabaseAdmin
        .from("webhook_events")
        .select("created_at, event_type, signature_valid, http_status")
        .eq("provider", "hitpay")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) {
        throw new HitpayAdminError(
          "DELIVERIES_UNAVAILABLE",
          "Recent webhook deliveries could not be loaded. Try again in a minute.",
        );
      }
      return (data ?? []) as HitpayWebhookDeliveryRow[];
    },
    async resolveDisplayNames(ids) {
      const { data, error } = await supabaseAdmin.from("profiles").select("id, display_name").in("id", ids);
      if (error) return {};
      return Object.fromEntries(
        (data ?? []).map((row) => [row.id, row.display_name?.trim() || "an admin"] as const),
      );
    },
    probeLiveKey: (apiKey) => probeHitpayLiveKey(apiKey),
    selectDuitNowQrHistory: loadDuitNowQrHistory,
  };
}

// ── 1. Read Settings ─────────────────────────────────────────────────────────

const EmptyStrictSchema = z.object({}).strict();

export const getPaymentOrchestrationSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => (input === undefined ? {} : strictParse(EmptyStrictSchema, input)))
  .handler(async ({ context }) => getHitpayAdminView(serverDeps(), context.userId));

export const getHitpayAdminSettings = getPaymentOrchestrationSettings;

// ── 2. Global Rail Mode Toggle ───────────────────────────────────────────────

const UpdateRailModeSchema = z
  .object({
    rail: z.enum(PAYMENT_RAILS),
    enabled: z.boolean(),
  })
  .strict();

export const updatePaymentRailMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(UpdateRailModeSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    await updatePaymentRail(deps, {
      actorId: context.userId,
      rail: data.rail as PaymentRail,
      enabled: data.enabled,
    });
    return getHitpayAdminView(deps, context.userId);
  });

export const updatePaymentRailFn = updatePaymentRailMode;

// ── 3. Domain Flexibility Matrix Rules ───────────────────────────────────────

const UpdateDomainRuleSchema = z
  .object({
    domain: z.enum(PAYMENT_DOMAINS),
    rail: z.enum(PAYMENT_RAILS),
    enabled: z.boolean(),
  })
  .strict();

export const updateDomainPaymentRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(UpdateDomainRuleSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    await updateDomainRule(deps, {
      actorId: context.userId,
      domain: data.domain as PaymentDomain,
      rail: data.rail as PaymentRail,
      enabled: data.enabled,
    });
    return getHitpayAdminView(deps, context.userId);
  });

export const updateDomainRuleFn = updateDomainPaymentRules;

// ── 4. WhatsApp & DuitNow Manual Rail Settings ───────────────────────────────

const UpdateManualRailsContractSchema = z
  .object({
    whatsapp_number: z.string().max(24).nullable().optional(),
    duitnow_account_name: z.string().max(120).nullable().optional(),
    duitnow_account_number: z.string().max(80).nullable().optional(),
    duitnow_qr_image_url: z.string().max(1000).nullable().optional(),
  })
  .strict();

const UpdateManualRailsLegacySchema = z
  .object({
    whatsappNumber: z.string().max(24).nullable(),
    duitnowAccountName: z.string().max(120).nullable(),
    duitnowAccountNumber: z.string().max(80).nullable(),
    duitnowQrImageUrl: z.string().max(1000).nullable(),
  })
  .strict();

export const updateWhatsAppAndDuitNowSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(UpdateManualRailsContractSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    const current = await getHitpayAdminView(deps, context.userId);
    const { data: rawSettings } = await supabaseAdmin
      .from("hitpay_settings")
      .select("duitnow_account_number")
      .eq("id", 1)
      .maybeSingle();

    await updateWhatsAppDuitNowSettings(deps, {
      actorId: context.userId,
      whatsappNumber: data.whatsapp_number !== undefined ? data.whatsapp_number : current.whatsapp_number,
      duitnowAccountName:
        data.duitnow_account_name !== undefined ? data.duitnow_account_name : current.duitnowAccountName,
      duitnowAccountNumber:
        data.duitnow_account_number !== undefined
          ? data.duitnow_account_number
          : ((rawSettings as { duitnow_account_number?: string | null } | null)?.duitnow_account_number ?? null),
      duitnowQrImageUrl:
        data.duitnow_qr_image_url !== undefined ? data.duitnow_qr_image_url : current.duitnowQrImageUrl,
    });
    await logAdminPaymentAudit(context.userId, "payment.manual_rails_updated", "1", {
      has_whatsapp: Boolean(data.whatsapp_number ?? current.whatsapp_number),
      has_duitnow_name: Boolean(data.duitnow_account_name ?? current.duitnowAccountName),
    });
    return getHitpayAdminView(deps, context.userId);
  });

export const updateWhatsAppDuitNowFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(UpdateManualRailsLegacySchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    const res = await updateWhatsAppDuitNowSettings(deps, {
      actorId: context.userId,
      ...data,
    });
    await logAdminPaymentAudit(context.userId, "payment.manual_rails_updated", "1", {
      has_whatsapp: Boolean(data.whatsappNumber),
      has_duitnow_name: Boolean(data.duitnowAccountName),
    });
    return res;
  });

// ── 5. Dual Secret Cards (Write-Only Vault) ──────────────────────────────────

const SaveCredentialsSchema = z
  .object({
    mode: z.enum(["sandbox", "live"]),
    api_key: z.string().min(8).max(512).optional(),
    salt: z.string().min(8).max(512).optional(),
    standby_salt: z.string().min(8).max(512).optional(),
  })
  .strict();

export const saveHitpayCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(SaveCredentialsSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);

    const updatedSlots: string[] = [];
    const prefix = data.mode;
    if (data.api_key !== undefined) {
      await setHitpaySecret(deps, {
        actorId: context.userId,
        slot: `${prefix}_api_key`,
        value: data.api_key,
      });
      updatedSlots.push(`${prefix}_api_key`);
    }
    if (data.salt !== undefined) {
      await setHitpaySecret(deps, {
        actorId: context.userId,
        slot: `${prefix}_salt`,
        value: data.salt,
      });
      updatedSlots.push(`${prefix}_salt`);
    }
    if (data.standby_salt !== undefined) {
      await setHitpaySecret(deps, {
        actorId: context.userId,
        slot: `${prefix}_standby_salt`,
        value: data.standby_salt,
      });
      updatedSlots.push(`${prefix}_standby_salt`);
    }
    if (updatedSlots.length === 0) {
      throw new Error("[invalid_input] Provide at least one credential field to save — enter API key, salt, or standby salt.");
    }

    await logAdminPaymentAudit(context.userId, "payment.hitpay_secrets_updated", prefix, {
      mode: prefix,
      slots: updatedSlots,
    });
    const settings = await getHitpayAdminView(deps, context.userId);
    return {
      mode: prefix,
      secrets: settings.secrets[prefix],
      toast: "Saved to encrypted vault" as const,
      settings,
    };
  });

const SaveSingleSlotSchema = z
  .object({
    slot: z.enum(HITPAY_SETTINGS_SLOTS),
    value: z.string().min(1).max(600),
  })
  .strict();

export const saveHitpayKeyOrSalt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(SaveSingleSlotSchema, input))
  .handler(async ({ context, data }) =>
    setHitpaySecret(serverDeps(), { actorId: context.userId, slot: data.slot, value: data.value }),
  );

// ── 6. GO LIVE Mode Switch Gate (T016) ───────────────────────────────────────

const SwitchModeContractSchema = z
  .object({
    target: z.enum(["sandbox", "live"]),
    confirm_phrase: z.string().max(60).optional(),
  })
  .strict();

const SwitchModeLegacySchema = z
  .object({
    mode: z.enum(["sandbox", "live"]),
    confirmation: z.string().max(60).default(""),
  })
  .strict();

export const switchHitpayMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (input && typeof input === "object" && "target" in (input as Record<string, unknown>)) {
      const parsed = strictParse(SwitchModeContractSchema, input);
      return { mode: parsed.target, confirmation: parsed.confirm_phrase ?? "" };
    }
    return strictParse(SwitchModeLegacySchema, input);
  })
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    const res = await setHitpayMode(deps, {
      actorId: context.userId,
      mode: data.mode,
      confirmation: data.confirmation ?? "",
      requiredPhrase: HITPAY_GO_LIVE_PHRASE,
    });
    await logAdminPaymentAudit(context.userId, "payment.hitpay_mode_switch", "1", {
      target: res.mode,
      live_check: res.liveCheck,
    });
    const settings = await getHitpayAdminView(deps, context.userId);
    return { ...settings, liveCheck: res.liveCheck };
  });

export const HITPAY_GO_LIVE_CONFIRMATION = HITPAY_GO_LIVE_PHRASE;

// ── 7. Store DuitNow QR Studio Backend (Spec 028 T103) ───────────────────────

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function decodeAndVerifyStoreDuitNowQr(
  actorId: string,
  filePath: string,
): Promise<{
  preview: StoreDuitNowQrPreviewResult;
  rawHash: string;
}> {
  if (!filePath.startsWith(STORE_QR_PREFIX) || filePath.includes("..")) {
    throw new Error("[duitnow_qr_invalid] Invalid QR storage path — upload the QR image through the admin QR studio.");
  }

  const { data: blob, error } = await supabaseAdmin.storage.from(STORE_QR_BUCKET).download(filePath);
  if (error || !blob) {
    throw new Error("[duitnow_qr_invalid] Uploaded QR file was not found in secure storage — upload the PNG again.");
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_QR_IMAGE_BYTES) {
    throw new Error("[duitnow_qr_invalid] QR image exceeds the 5 MB limit — upload a cropped PNG of the QR.");
  }

  const verified = await verifyPaymentQrBytes(bytes);
  if (!verified.ok) {
    throw new Error(`[duitnow_qr_invalid] ${verified.reason} — upload a clear, uncropped DuitNow QR.`);
  }
  const parsed = verified.parsed;

  if (parsed.kind !== "emvco" || parsed.countryCode !== "MY") {
    throw new Error(
      "[duitnow_qr_invalid] QR must be an EMVCo Malaysian DuitNow merchant/personal QR (country MY) — upload a clear, uncropped DuitNow QR.",
    );
  }

  const currencyMyr = !parsed.currencyNumeric || parsed.currencyNumeric === "458";
  if (!currencyMyr) {
    throw new Error(
      "[duitnow_qr_invalid] QR currency is not MYR (458) — upload a Malaysian Ringgit DuitNow QR.",
    );
  }

  const checks: StoreDuitNowQrChecks = {
    decoded: true,
    emvco: true,
    crc_valid: true,
    country_my: parsed.countryCode === "MY",
    currency_myr: currencyMyr,
    kind: parsed.isDuitNow ? "duitnow_emvco" : "malaysia_national_qr",
  };

  const rawHash = await sha256Hex(verified.raw);
  const diffHash = await sha256Hex(
    JSON.stringify({ actorId, filePath, merchantName: parsed.merchantName, rawHash }),
  );

  return {
    preview: {
      file_path: filePath,
      merchant_name: parsed.merchantName,
      checks,
      diff_hash: diffHash,
    },
    rawHash,
  };
}

export const createStoreDuitNowQrUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => (input === undefined ? {} : strictParse(EmptyStrictSchema, input)))
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const filePath = `${STORE_QR_PREFIX}${crypto.randomUUID()}.png`;
    const { data, error } = await supabaseAdmin.storage.from(STORE_QR_BUCKET).createSignedUploadUrl(filePath);
    if (error || !data) {
      throw new Error("[storage_unavailable] Could not prepare secure QR upload — try again in a minute.");
    }
    return {
      file_path: filePath,
      signed_url: data.signedUrl,
      token: data.token,
    };
  });

const UploadStoreQrSchema = z
  .object({
    file_path: z.string().min(5).max(500),
  })
  .strict();

export const uploadStoreDuitNowQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(UploadStoreQrSchema, input))
  .handler(async ({ context, data }): Promise<StoreDuitNowQrPreviewResult> => {
    await assertAdmin(context.userId);
    const { preview } = await decodeAndVerifyStoreDuitNowQr(context.userId, data.file_path);
    return preview;
  });

const ConfirmStoreQrSchema = z
  .object({
    file_path: z.string().min(5).max(500),
    diff_hash: z.string().regex(/^[a-f0-9]{64}$/),
    account_name_override: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

export const confirmStoreDuitNowQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(ConfirmStoreQrSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);
    const { preview, rawHash } = await decodeAndVerifyStoreDuitNowQr(context.userId, data.file_path);
    if (preview.diff_hash !== data.diff_hash) {
      throw new Error("[confirm_token_stale] QR preview changed before confirmation — preview the QR again.");
    }

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(STORE_QR_BUCKET)
      .createSignedUrl(data.file_path, FIVE_YEARS_SECONDS);
    if (signErr || !signed?.signedUrl) {
      throw new Error("[storage_unavailable] Could not sign verified DuitNow QR — try again in a minute.");
    }

    const nowIso = new Date().toISOString();
    const accountName = data.account_name_override?.trim() || preview.merchant_name || "ILWIR SPORTS SDN BHD";

    // Deactivate previous active QR history rows and record the new active QR (best-effort before M4 apply).
    try {
      await (supabaseAdmin as any)
        .from("store_duitnow_qr_history")
        .update({ deactivated_at: nowIso })
        .is("deactivated_at", null);

      await (supabaseAdmin as any).from("store_duitnow_qr_history").insert({
        image_path: data.file_path,
        merchant_name: preview.merchant_name,
        verify_result: { checks: preview.checks, emv_sha256: rawHash },
        uploaded_by: context.userId,
        activated_at: nowIso,
      });
    } catch (histErr) {
      console.warn("[hitpay-settings] store_duitnow_qr_history write skipped prior to M4", (histErr as Error).message);
    }

    const patchWithVerify = {
      duitnow_qr_image_url: signed.signedUrl,
      duitnow_account_name: accountName,
      duitnow_qr_verified_at: nowIso,
      duitnow_qr_merchant_name: preview.merchant_name,
      updated_at: nowIso,
      updated_by: context.userId,
    };
    const { error: upErr } = await (supabaseAdmin as any)
      .from("hitpay_settings")
      .update(patchWithVerify)
      .eq("id", 1);

    if (upErr) {
      // Fallback if M4 columns not yet applied live.
      const { error: fallbackErr } = await supabaseAdmin
        .from("hitpay_settings")
        .update({
          duitnow_qr_image_url: signed.signedUrl,
          duitnow_account_name: accountName,
          updated_at: nowIso,
          updated_by: context.userId,
        })
        .eq("id", 1);
      if (fallbackErr) {
        throw new Error("[qr_save_failed] Verified QR could not be saved to payment settings — try again.");
      }
    }

    await logAdminPaymentAudit(context.userId, "payment.duitnow_qr_uploaded", data.file_path, {
      file_path: data.file_path,
      merchant_name: preview.merchant_name,
      account_name: accountName,
      emv_sha256: rawHash,
    });

    return getHitpayAdminView(deps, context.userId);
  });

const RestoreStoreQrSchema = z
  .object({
    history_id: z.string().uuid(),
  })
  .strict();

export const restoreStoreDuitNowQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => strictParse(RestoreStoreQrSchema, input))
  .handler(async ({ context, data }) => {
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);

    const { data: row, error } = await (supabaseAdmin as any)
      .from("store_duitnow_qr_history")
      .select("id, image_path, merchant_name")
      .eq("id", data.history_id)
      .maybeSingle();

    if (error || !row) {
      throw new Error("[qr_history_not_found] Historical QR entry was not found — refresh and choose another entry.");
    }

    const imagePath = String(row.image_path);
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(STORE_QR_BUCKET)
      .createSignedUrl(imagePath, FIVE_YEARS_SECONDS);
    if (signErr || !signed?.signedUrl) {
      throw new Error("[storage_unavailable] Stored QR image could not be signed — upload a fresh QR.");
    }

    const nowIso = new Date().toISOString();
    const merchantName = typeof row.merchant_name === "string" ? row.merchant_name : null;

    await (supabaseAdmin as any)
      .from("store_duitnow_qr_history")
      .update({ deactivated_at: nowIso })
      .is("deactivated_at", null);

    await (supabaseAdmin as any)
      .from("store_duitnow_qr_history")
      .update({ activated_at: nowIso, deactivated_at: null })
      .eq("id", data.history_id);

    await (supabaseAdmin as any)
      .from("hitpay_settings")
      .update({
        duitnow_qr_image_url: signed.signedUrl,
        ...(merchantName ? { duitnow_account_name: merchantName, duitnow_qr_merchant_name: merchantName } : {}),
        duitnow_qr_verified_at: nowIso,
        updated_at: nowIso,
        updated_by: context.userId,
      })
      .eq("id", 1);

    await logAdminPaymentAudit(context.userId, "payment.duitnow_qr_restored", data.history_id, {
      history_id: data.history_id,
      image_path: imagePath,
      merchant_name: merchantName,
    });

    return getHitpayAdminView(deps, context.userId);
  });

export const removeStoreDuitNowQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => (input === undefined ? {} : strictParse(EmptyStrictSchema, input)))
  .handler(async ({ context }) => {
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);
    const nowIso = new Date().toISOString();

    try {
      await (supabaseAdmin as any)
        .from("store_duitnow_qr_history")
        .update({ deactivated_at: nowIso })
        .is("deactivated_at", null);
    } catch (histErr) {
      console.warn("[hitpay-settings] store_duitnow_qr_history deactivate skipped prior to M4", (histErr as Error).message);
    }

    const { error } = await (supabaseAdmin as any)
      .from("hitpay_settings")
      .update({
        duitnow_qr_image_url: null,
        duitnow_qr_verified_at: null,
        duitnow_qr_merchant_name: null,
        updated_at: nowIso,
        updated_by: context.userId,
      })
      .eq("id", 1);

    if (error) {
      await supabaseAdmin
        .from("hitpay_settings")
        .update({
          duitnow_qr_image_url: null,
          updated_at: nowIso,
          updated_by: context.userId,
        })
        .eq("id", 1);
    }

    await logAdminPaymentAudit(context.userId, "payment.duitnow_qr_removed", "1", {
      removed_at: nowIso,
    });

    return getHitpayAdminView(deps, context.userId);
  });

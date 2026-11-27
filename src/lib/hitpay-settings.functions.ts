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
import {
  getHitpayAdminView,
  HITPAY_GO_LIVE_PHRASE,
  HITPAY_SETTINGS_SLOTS,
  HitpayAdminError,
  type HitpayAdminSettingsView,
  setHitpaySecret,
  updateWhatsAppDuitNowSettings,
  type HitpaySettingsDeps,
  type HitpayWebhookDeliveryRow,
} from "@/lib/hitpay-settings.server";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type PaymentDomain,
  type PaymentRail,
  type StoreDuitNowQrHistoryItem,
  type StoreDuitNowQrPreviewResult,
} from "@/lib/hitpay-settings.types";

const STORE_QR_BUCKET = "manual-payments";
const STORE_QR_PREFIX = "store-duitnow-qr/";
const FIVE_YEARS_SECONDS = 60 * 60 * 24 * 365 * 5;

function assertVerifiedQrAccountNameUnchanged(
  current: HitpayAdminSettingsView,
  proposedName: string | null | undefined,
): void {
  if (!current.duitnow.qr_verified_at || proposedName === undefined) return;
  const currentName = current.duitnowAccountName?.trim() || null;
  const nextName = proposedName?.trim() || null;
  if (nextName !== currentName) {
    throw new Error(
      "[duitnow_qr_use_studio] Change the verified QR account name through QR Studio confirmation.",
    );
  }
}
const qrMutations = supabaseAdmin as unknown as {
  rpc(
    name: string,
    params: Record<string, unknown>,
  ): Promise<{ data: { ok?: boolean } | null; error: unknown }>;
};

function strictParse<T>(schema: z.ZodType<T>, input: unknown): T {
  const res = schema.safeParse(input ?? {});
  if (!res.success) {
    const issue = res.error.issues[0];
    const detail = issue
      ? `${issue.path.join(".") || "input"}: ${issue.message}`
      : "invalid fields";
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
  const { data, error } = await supabaseAdmin
    .from("store_duitnow_qr_history")
    .select("id, image_path, merchant_name, uploaded_by, created_at, activated_at, deactivated_at")
    .order("created_at", { ascending: false })
    .limit(15);

  if (error || !Array.isArray(data)) {
    throw new Error("[qr_history_unavailable] DuitNow QR history could not be loaded — try again.");
  }

  return Promise.all(
    data.map(async (row: Record<string, unknown>) => {
      const imagePath = String(row.image_path ?? "");
      let signedUrl: string | null = null;
      if (imagePath) {
        const { data: signed, error: signError } = await supabaseAdmin.storage
          .from(STORE_QR_BUCKET)
          .createSignedUrl(imagePath, 60 * 60);
        if (signError || !signed?.signedUrl) {
          throw new Error(
            "[qr_history_unavailable] A historical QR image could not be loaded — try again.",
          );
        }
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

async function loadSettingsAfterQrChange(deps: HitpaySettingsDeps, actorId: string) {
  try {
    return await getHitpayAdminView(deps, actorId);
  } catch {
    throw new Error(
      "[qr_saved_refresh_failed] QR change saved, but settings could not be reloaded — refresh to verify.",
    );
  }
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
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name")
        .in("id", ids);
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

// Legacy credential and destination writers also require the new authority.
async function requirePaymentSettingsWriteAuthority(actorId: string) {
  const { assertPaymentSettingsWriteAuthority } =
    await import("./store/payment-configuration.server");
  return assertPaymentSettingsWriteAuthority(actorId);
}

export const getPaymentOrchestrationSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    input === undefined ? {} : strictParse(EmptyStrictSchema, input),
  )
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
  .handler(async ({ context }): Promise<HitpayAdminSettingsView> => {
    await assertAdmin(context.userId);
    throw new Error(
      "Use Verified payment configuration: preview and confirm the revision-bound change.",
    );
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
  .handler(async ({ context }): Promise<HitpayAdminSettingsView> => {
    await assertAdmin(context.userId);
    throw new Error(
      "Use Verified payment configuration: preview and confirm the revision-bound change.",
    );
  });

export const updateDomainRuleFn = updateDomainPaymentRules;

// ── 4. WhatsApp & DuitNow Manual Rail Settings ───────────────────────────────

const UpdateManualRailsContractSchema = z
  .object({
    expected_revision: z.string().regex(/^[a-f0-9]{32}$/),
    expected_whatsapp_number: z.string().nullable(),
    expected_duitnow_account_name: z.string().nullable(),
    expected_duitnow_account_number_masked: z.string().nullable(),
    expected_duitnow_qr_image_url: z.string().nullable(),
    whatsapp_number: z.string().max(24).nullable().optional(),
    duitnow_account_name: z.string().max(120).nullable().optional(),
    duitnow_account_number: z.string().max(80).nullable().optional(),
    duitnow_qr_image_url: z.string().max(1000).nullable().optional(),
  })
  .strict();

const UpdateManualRailsLegacySchema = z
  .object({
    expected_revision: z.string().regex(/^[a-f0-9]{32}$/),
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
    const currentRevision = await requirePaymentSettingsWriteAuthority(context.userId);
    if (data.expected_revision !== currentRevision) {
      throw new Error(
        "[manual_rails_stale] Payment details changed in another session. Review the latest values.",
      );
    }
    const deps = serverDeps();
    const current = await getHitpayAdminView(deps, context.userId);
    // The settings and revision queries are independent. Require the contact
    // baseline the editor actually displayed, not merely a fresh revision.
    if (
      data.expected_whatsapp_number !== (current.whatsapp_number ?? null) ||
      data.expected_duitnow_account_name !== (current.duitnowAccountName ?? null) ||
      data.expected_duitnow_account_number_masked !== (current.duitnowAccountNumber ?? null) ||
      data.expected_duitnow_qr_image_url !== (current.duitnowQrImageUrl ?? null)
    ) {
      throw new Error("[manual_rails_stale] Payment contact snapshot changed. Use latest details before saving.");
    }
    if (
      data.duitnow_qr_image_url !== undefined &&
      data.duitnow_qr_image_url !== current.duitnowQrImageUrl
    ) {
      throw new Error(
        "[duitnow_qr_use_studio] Change the QR through the verified DuitNow QR studio.",
      );
    }
    assertVerifiedQrAccountNameUnchanged(current, data.duitnow_account_name);
    const { data: rawSettings, error: settingsError } = await supabaseAdmin
      .from("hitpay_settings")
      .select("duitnow_account_number")
      .eq("id", 1)
      .maybeSingle();
    if (settingsError || !rawSettings) {
      throw new Error(
        "[manual_rails_save_failed] Payment settings could not be loaded — try again.",
      );
    }

    await updateWhatsAppDuitNowSettings(deps, {
      actorId: context.userId,
      expectedRevision: data.expected_revision,
      whatsappNumber:
        data.whatsapp_number !== undefined ? data.whatsapp_number : current.whatsapp_number,
      duitnowAccountName:
        data.duitnow_account_name !== undefined
          ? data.duitnow_account_name
          : current.duitnowAccountName,
      duitnowAccountNumber:
        data.duitnow_account_number !== undefined
          ? data.duitnow_account_number
          : ((rawSettings as { duitnow_account_number?: string | null } | null)
              ?.duitnow_account_number ?? null),
      duitnowQrImageUrl:
        data.duitnow_qr_image_url !== undefined
          ? data.duitnow_qr_image_url
          : current.duitnowQrImageUrl,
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
    const currentRevision = await requirePaymentSettingsWriteAuthority(context.userId);
    if (data.expected_revision !== currentRevision) {
      throw new Error(
        "[manual_rails_stale] Payment details changed in another session. Review the latest values.",
      );
    }
    const deps = serverDeps();
    const current = await getHitpayAdminView(deps, context.userId);
    if (data.duitnowQrImageUrl !== current.duitnowQrImageUrl) {
      throw new Error(
        "[duitnow_qr_use_studio] Change the QR through the verified DuitNow QR studio.",
      );
    }
    assertVerifiedQrAccountNameUnchanged(current, data.duitnowAccountName);
    const { expected_revision, ...legacyFields } = data;
    const res = await updateWhatsAppDuitNowSettings(deps, {
      actorId: context.userId,
      expectedRevision: expected_revision,
      ...legacyFields,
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
    expected_revision: z.string().regex(/^[a-f0-9]{32}$/),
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
    const revision = await requirePaymentSettingsWriteAuthority(context.userId);
    if (data.expected_revision !== revision) {
      throw new Error("[payment_config_stale] Credentials were changed in another admin session. Refresh before saving.");
    }
    const deps = serverDeps();
    const { mode: prefix, expected_revision: _observedRevision, ...fields } = data;
    const values = Object.fromEntries(
      Object.entries(fields)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, v!.trim()]),
    );
    if (
      !Object.keys(values).length ||
      Object.values(values).some((v) => !/^\S{8,512}$/.test(v)) ||
      new Set(Object.values(values)).size !== Object.keys(values).length
    ) {
      throw new Error("[invalid_input] Provide distinct valid credential values without spaces.");
    }
    const expectedSlots = Object.keys(values)
      .map((k) => prefix + "_" + k)
      .sort();
    const result = await deps.db.rpc("admin_save_hitpay_credentials_v2", {
      p_actor: context.userId,
      p_revision: revision,
      p_mode: prefix,
      p_values: values,
    });
    const receipt = z
      .object({ ok: z.literal(true), slots: z.array(z.string()) })
      .strict()
      .safeParse(result.data);
    if (
      result.error ||
      !receipt.success ||
      JSON.stringify(receipt.data.slots.slice().sort()) !== JSON.stringify(expectedSlots)
    )
      throw new Error(
        "Credential save could not be verified. Refresh stored status before retrying.",
      );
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
  .handler(async ({ context, data }) => {
    await requirePaymentSettingsWriteAuthority(context.userId);
    return setHitpaySecret(serverDeps(), {
      actorId: context.userId,
      slot: data.slot,
      value: data.value,
    });
  });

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
  .handler(async ({ context }): Promise<HitpayAdminSettingsView> => {
    await assertAdmin(context.userId);
    throw new Error(
      "Use Verified payment configuration: preview and confirm the revision-bound change.",
    );
  });

export const HITPAY_GO_LIVE_CONFIRMATION = HITPAY_GO_LIVE_PHRASE;

// ── 7. Store DuitNow QR Studio Backend (Spec 028 T103) ───────────────────────

export const createStoreDuitNowQrUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    input === undefined ? {} : strictParse(EmptyStrictSchema, input),
  )
  .handler(async ({ context }) => {
    await requirePaymentSettingsWriteAuthority(context.userId);
    await assertAdmin(context.userId);
    const filePath = `${STORE_QR_PREFIX}${crypto.randomUUID()}.png`;
    const { data, error } = await supabaseAdmin.storage
      .from(STORE_QR_BUCKET)
      .createSignedUploadUrl(filePath);
    if (error || !data) {
      throw new Error(
        "[storage_unavailable] Could not prepare secure QR upload — try again in a minute.",
      );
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
    await requirePaymentSettingsWriteAuthority(context.userId);
    await assertAdmin(context.userId);
    const { decodeAndVerifyStoreDuitNowQr } = await import("@/lib/store-duitnow-qr.server");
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
    await requirePaymentSettingsWriteAuthority(context.userId);
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);
    const { decodeAndVerifyStoreDuitNowQr } = await import("@/lib/store-duitnow-qr.server");
    const { preview, rawHash } = await decodeAndVerifyStoreDuitNowQr(
      context.userId,
      data.file_path,
    );
    if (preview.diff_hash !== data.diff_hash) {
      throw new Error(
        "[confirm_token_stale] QR preview changed before confirmation — preview the QR again.",
      );
    }

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(STORE_QR_BUCKET)
      .createSignedUrl(data.file_path, FIVE_YEARS_SECONDS);
    if (signErr || !signed?.signedUrl) {
      throw new Error(
        "[storage_unavailable] Could not sign verified DuitNow QR — try again in a minute.",
      );
    }

    const accountName = data.account_name_override?.trim() || preview.merchant_name;
    if (!accountName) {
      throw new Error(
        "[duitnow_account_name_required] Enter the account name before activating this QR.",
      );
    }
    const { data: result, error: saveError } = await qrMutations.rpc(
      "admin_activate_store_duitnow_qr",
      {
        p_actor: context.userId,
        p_url: signed.signedUrl,
        p_file_path: data.file_path,
        p_merchant_name: preview.merchant_name,
        p_account_name: accountName,
        p_verify_result: { checks: preview.checks, emv_sha256: rawHash },
        p_history_id: null,
      },
    );
    if (saveError || !result?.ok) {
      throw new Error("[qr_save_failed] Verified QR and history could not be saved — try again.");
    }

    return loadSettingsAfterQrChange(deps, context.userId);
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
    await requirePaymentSettingsWriteAuthority(context.userId);
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);

    const { data: row, error } = await supabaseAdmin
      .from("store_duitnow_qr_history")
      .select("id, image_path, merchant_name, account_name, verify_result")
      .eq("id", data.history_id)
      .maybeSingle();

    if (error || !row) {
      throw new Error(
        "[qr_history_not_found] Historical QR entry was not found — refresh and choose another entry.",
      );
    }

    const imagePath = String(row.image_path);
    // Historical storage objects can disappear or change; verify the current
    // bytes again before making an old destination active.
    const { decodeAndVerifyStoreDuitNowQr } = await import("@/lib/store-duitnow-qr.server");
    const { preview, rawHash } = await decodeAndVerifyStoreDuitNowQr(
      context.userId,
      imagePath,
      true,
    );
    const oldVerification = row.verify_result as { emv_sha256?: unknown } | null;
    if (oldVerification?.emv_sha256 !== rawHash) {
      throw new Error(
        "[qr_history_changed] Historical QR no longer matches its verified record — upload it again.",
      );
    }
    if (typeof row.account_name !== "string" || !row.account_name.trim()) {
      throw new Error(
        "[qr_history_account_unknown] This QR has no confirmed account identity — upload and confirm it again.",
      );
    }
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(STORE_QR_BUCKET)
      .createSignedUrl(imagePath, FIVE_YEARS_SECONDS);
    if (signErr || !signed?.signedUrl) {
      throw new Error(
        "[storage_unavailable] Stored QR image could not be signed — upload a fresh QR.",
      );
    }

    const { data: result, error: saveError } = await qrMutations.rpc(
      "admin_activate_store_duitnow_qr",
      {
        p_actor: context.userId,
        p_url: signed.signedUrl,
        p_file_path: imagePath,
        p_merchant_name: preview.merchant_name,
        p_account_name: row.account_name,
        p_verify_result: { checks: preview.checks, emv_sha256: rawHash },
        p_history_id: data.history_id,
      },
    );
    if (saveError || !result?.ok) {
      throw new Error("[qr_restore_failed] QR and history could not be restored — try again.");
    }

    return loadSettingsAfterQrChange(deps, context.userId);
  });

export const removeStoreDuitNowQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    input === undefined ? {} : strictParse(EmptyStrictSchema, input),
  )
  .handler(async ({ context }) => {
    await requirePaymentSettingsWriteAuthority(context.userId);
    const deps = serverDeps();
    await deps.assertAdmin(context.userId);
    const { data: result, error } = await qrMutations.rpc("admin_remove_store_duitnow_qr", {
      p_actor: context.userId,
    });
    if (error || !result?.ok) {
      throw new Error("[qr_remove_failed] QR and history could not be updated — try again.");
    }

    return loadSettingsAfterQrChange(deps, context.userId);
  });

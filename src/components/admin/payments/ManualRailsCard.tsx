import { useState, useRef, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  QrCode,
  MessageSquare,
  UploadCloud,
  CheckCircle2,
  XCircle,
  ExternalLink,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Check,
  X,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updateWhatsAppAndDuitNowSettings,
  createStoreDuitNowQrUploadUrl,
  uploadStoreDuitNowQr,
  confirmStoreDuitNowQr,
  restoreStoreDuitNowQr,
  removeStoreDuitNowQr,
} from "@/lib/hitpay-settings.functions";
import type {
  HitpayAdminSettingsView,
  StoreDuitNowQrPreviewResult,
  StoreDuitNowQrHistoryItem,
} from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import { AsyncButton } from "@/components/ui/async-button";

import type {PaymentConfigView} from "@/lib/store/payment-configuration";

interface ManualRailsCardProps {
  authority?: PaymentConfigView;
  settings: HitpayAdminSettingsView;
  scope: string;
  readOnly?: boolean;
  acceptancePaused?: boolean;
  revision?: string | null;
}

const MAX_QR_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ManualRailsCard({
  settings,
  scope,
  readOnly = false,
  acceptancePaused = false,
  authority,
  revision = null,
}: ManualRailsCardProps) {
  const qc = useQueryClient();
  const updateContact = useServerFn(updateWhatsAppAndDuitNowSettings);
  const getUploadUrl = useServerFn(createStoreDuitNowQrUploadUrl);
  const uploadQr = useServerFn(uploadStoreDuitNowQr);
  const confirmQr = useServerFn(confirmStoreDuitNowQr);
  const restoreQr = useServerFn(restoreStoreDuitNowQr);
  const removeQr = useServerFn(removeStoreDuitNowQr);

  // Form states — NEVER pre-populate accountNumber with the masked ****xxxx value!
  const [whatsapp, setWhatsapp] = useState(
    settings.whatsapp_number ?? settings.whatsappNumber ?? "",
  );
  const [accountName, setAccountName] = useState(
    settings.duitnow?.account_name ?? settings.duitnowAccountName ?? "",
  );
  const [accountNumberInput, setAccountNumberInput] = useState("");
  const [contactRevision, setContactRevision] = useState<string | null>(revision);
  const ownSaveAwaitingRefreshRef = useRef(false);

  const maskedAccountNumber =
    settings.duitnow?.account_number_masked ?? settings.duitnowAccountNumber ?? null;

  const incomingWhatsapp = settings.whatsapp_number ?? settings.whatsappNumber ?? "";
  const incomingAccountName = settings.duitnow?.account_name ?? settings.duitnowAccountName ?? "";
  const serverContactRef = useRef({ whatsapp: incomingWhatsapp, accountName: incomingAccountName });
  const localContactRef = useRef({ whatsapp, accountName, accountNumberInput, contactRevision });
  // Keep user drafts in a ref: server snapshots must not trigger an effect on every keystroke.
  useEffect(() => {
    localContactRef.current = { whatsapp, accountName, accountNumberInput, contactRevision };
  }, [whatsapp, accountName, accountNumberInput, contactRevision]);
  useEffect(() => {
    // Realtime updates refresh untouched inputs, not unsaved local edits.
    const previous = serverContactRef.current;
    const local = localContactRef.current;
    const wasDirty =
      local.whatsapp !== previous.whatsapp ||
      local.accountName !== previous.accountName ||
      local.accountNumberInput.trim() !== "";
    setWhatsapp((draft) => (draft === previous.whatsapp ? incomingWhatsapp : draft));
    setAccountName((draft) => (draft === previous.accountName ? incomingAccountName : draft));
    serverContactRef.current = { whatsapp: incomingWhatsapp, accountName: incomingAccountName };
    if (!wasDirty || ownSaveAwaitingRefreshRef.current || local.contactRevision === null) {
      setContactRevision(revision);
      ownSaveAwaitingRefreshRef.current = false;
    }
  }, [incomingWhatsapp, incomingAccountName, revision]);
  const contactConflict = Boolean(revision && contactRevision && revision !== contactRevision);
  const useLatestContact = () => {
    setWhatsapp(incomingWhatsapp);
    setAccountName(incomingAccountName);
    setAccountNumberInput("");
    setContactRevision(revision);
    ownSaveAwaitingRefreshRef.current = false;
  };

  // QR Studio states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [qrPreview, setQrPreview] = useState<StoreDuitNowQrPreviewResult | null>(null);
  const [previewAccountName, setPreviewAccountName] = useState("");
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const clearPreviewState = () => {
    setQrPreview(null);
    setPreviewAccountName("");
    setPreviewImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
    };
  }, [previewImageUrl]);

  // Contact settings mutation
  const contactMutation = useMutation({
    mutationFn: async () => {
      if (readOnly) throw Error("Payment destinations are paused pending verification.");
      if (!revision || !contactRevision || contactConflict) {
        throw Error(
          "Payment details changed in another admin session. Use latest details before saving.",
        );
      }
      const nextAccNum = accountNumberInput.trim();
      const payload: {
        expected_revision: string;
        expected_whatsapp_number: string | null;
        expected_duitnow_account_name: string | null;
        expected_duitnow_account_number_masked: string | null;
        expected_duitnow_qr_image_url: string | null;
        whatsapp_number?: string | null;
        duitnow_account_name?: string | null;
        duitnow_account_number?: string | null;
      } = {
        expected_revision: contactRevision,
        expected_whatsapp_number: settings.whatsapp_number ?? settings.whatsappNumber ?? null,
        expected_duitnow_account_name: settings.duitnow?.account_name ?? settings.duitnowAccountName ?? null,
        expected_duitnow_account_number_masked: maskedAccountNumber,
        expected_duitnow_qr_image_url: settings.duitnow?.qr_image_url ?? settings.duitnowQrImageUrl ?? null,
        whatsapp_number: whatsapp.trim() || null,
        duitnow_account_name: accountName.trim() || null,
      };
      if (nextAccNum && !nextAccNum.includes("*")) {
        payload.duitnow_account_number = nextAccNum;
      }
      return updateContact({ data: payload });
    },
    onSuccess: () => {
      ownSaveAwaitingRefreshRef.current = true;
      setContactRevision(null);
      toast.success("WhatsApp and DuitNow details updated");
      setAccountNumberInput("");
      void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update contact settings");
    },
  });

  // QR Confirm mutation
  const confirmMutation = useMutation({
    mutationFn: async (preview: StoreDuitNowQrPreviewResult) => {
      if (readOnly) throw Error("Payment destinations are paused pending verification.");
      const override = previewAccountName.trim() || preview.merchant_name || undefined;
      return confirmQr({
        data: {
          file_path: preview.file_path,
          diff_hash: preview.diff_hash,
          ...(override ? { account_name_override: override } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success("Store DuitNow QR verified and activated!");
      clearPreviewState();
      void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to confirm QR");
    },
  });

  // Restore QR mutation
  const restoreMutation = useMutation({
    mutationFn: async (historyId: string) => {
      if (readOnly) throw Error("Payment destinations are paused pending verification.");
      return restoreQr({ data: { history_id: historyId } });
    },
    onSuccess: () => {
      toast.success("Historical DuitNow QR restored");
      void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to restore QR");
    },
  });

  // Remove QR mutation
  const removeMutation = useMutation({
    mutationFn: async () => {
      if (readOnly) throw Error("Payment destinations are paused pending verification.");
      return removeQr({ data: {} });
    },
    onSuccess: () => {
      toast.success("Active DuitNow QR removed");
      void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove QR");
    },
  });

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (PNG, JPG, or WEBP)");
      return;
    }
    if (file.size > MAX_QR_FILE_SIZE_BYTES) {
      toast.error("Image file must be 5 MB or smaller");
      return;
    }

    try {
      setUploadingQr(true);
      const localPreview = URL.createObjectURL(file);
      setPreviewImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return localPreview;
      });

      const uploadSlot = await getUploadUrl({ data: {} });
      const putRes = await fetch(uploadSlot.signed_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });

      if (!putRes.ok) {
        throw new Error(`Upload storage error: HTTP ${putRes.status}`);
      }

      const previewRes = await uploadQr({
        data: { file_path: uploadSlot.file_path },
      });

      setQrPreview(previewRes);
      setPreviewAccountName(previewRes.merchant_name ?? "");
      toast.success("QR code decoded successfully");
    } catch (err) {
      console.warn("[ManualRailsCard] QR upload or decode error", err);
      toast.error(err instanceof Error ? err.message : "Could not process QR image");
      clearPreviewState();
    } finally {
      setUploadingQr(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const activeQrUrl = settings.duitnow?.qr_image_url ?? settings.duitnowQrImageUrl;
  const activeMerchantName =
    settings.duitnow?.qr_merchant_name ??
    settings.duitnow?.account_name ??
    settings.duitnowAccountName;
  const isQrVerified = Boolean(settings.duitnow?.qr_verified_at);

  const savedWhatsapp=settings.whatsapp_number??settings.whatsappNumber??"";
  const cleanWhatsappDigits = savedWhatsapp.replace(/[^\d]/g, "");

  // Readiness checklist calculations (D11: verified QR + payee name; account number optional)
  const isWaPhoneConfigured = /^\+?[1-9]\d{6,14}$/.test(savedWhatsapp.trim());
  const isWaEnabled = settings.rails?.whatsapp?.enabled ?? settings.whatsappEnabled;

  
  const isDuitNowEnabled = settings.rails?.duitnow?.enabled ?? settings.duitnowEnabled;

  const activeMode = settings.active_mode ?? settings.mode;
  const isHitPayConfigured = activeMode === "live" ? settings.liveReady : settings.sandboxReady;
  const isHitPayEnabled = settings.rails?.hitpay?.enabled ?? settings.hitpayEnabled;

  // Only the verified server snapshot decides customer-routing status.
  // Stored assets and unsaved editor drafts are not provider readiness proof.
  const routingStatus=(rail:"hitpay"|"whatsapp"|"duitnow")=>{
    if(!authority)return {label:"Unverified",color:"text-amber-400"};
    if(!authority.enabled[rail])return {label:"Off",color:"text-muted-foreground"};
    if(authority.configured?.[rail]===false)return {label:"Not configured",color:"text-amber-400"};
    if(acceptancePaused||authority.effective_domain_rails.store?.[rail]!==true)return {label:"Not available for Store",color:"text-amber-400"};
    return {label:authority.mode==="sandbox"?"Sandbox ready":"Live ready",color:"text-emerald-400"};
  };
  const historyList: StoreDuitNowQrHistoryItem[] = settings.duitnow?.history ?? [];

  return (
    <fieldset disabled={readOnly} className="min-w-0 space-y-6">
      {readOnly && (
        <p
          role="status"
          className="rounded-lg border border-amber-500/30 p-3 text-xs text-muted-foreground"
        >
          Stored payment destinations. Changes remain paused; provider availability is unverified.
        </p>
      )}
      {/* Contact & DuitNow Account Details Card */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2 text-emerald-400">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                WhatsApp &amp; DuitNow Account Setup
              </h3>
              <p className="text-xs text-muted-foreground">
                Customer-facing coordinates surfaced on receipts and order messaging.
              </p>
            </div>
          </div>
          {cleanWhatsappDigits && (
            <a
              href={`https://wa.me/${cleanWhatsappDigits}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 sm:self-auto"
            >
              <span>Test WhatsApp Link</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="wa-phone" className="text-xs text-muted-foreground">
              WhatsApp Order Phone (E.164)
            </Label>
            <Input
              id="wa-phone"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+60179242617"
              inputMode="tel"
              className="mt-1 min-h-11 font-mono text-xs"
            />
            <p className="mt-1 text-[10px] text-muted-foreground">
              Include country code e.g. +6017...
            </p>
          </div>

          <div>
            <Label htmlFor="dn-name" className="text-xs text-muted-foreground">
              DuitNow Account Name
            </Label>
            <Input
              id="dn-name"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="ILWIR SPORTS SDN BHD"
              className="mt-1 min-h-11 text-xs"
            />
            <p className="mt-1 text-[10px] text-muted-foreground">
              Official payee or registered business name
            </p>
          </div>

          <div>
            <Label htmlFor="dn-num" className="text-xs text-muted-foreground">
              DuitNow Account / Business ID (Optional)
            </Label>
            <Input
              id="dn-num"
              value={accountNumberInput}
              onChange={(e) => setAccountNumberInput(e.target.value)}
              placeholder={
                maskedAccountNumber
                  ? `Saved: ${maskedAccountNumber} (enter new to replace)`
                  : "Optional account or SSM number"
              }
              className="mt-1 min-h-11 font-mono text-xs"
            />
            <p className="mt-1 text-[10px] text-muted-foreground">
              {maskedAccountNumber
                ? `Currently stored as ${maskedAccountNumber} · leave blank to keep`
                : "Masked on admin & public surfaces for fraud prevention"}
            </p>
          </div>
        </div>

        {contactConflict && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 p-3 text-xs"
          >
            Payment details changed in another admin session. Your unsaved draft was kept.
            <Button type="button" variant="outline" size="sm" onClick={useLatestContact}>
              Use latest details
            </Button>
          </div>
        )}
        <div className="mt-4 flex justify-end">
          <AsyncButton
            size="sm"
            onClick={() => contactMutation.mutateAsync()}
            disabled={readOnly || contactMutation.isPending || contactConflict || !contactRevision}
            loading={contactMutation.isPending}
            className="min-h-11 px-4 text-xs font-semibold"
          >
            Save Account Details
          </AsyncButton>
        </div>
      </div>

      {/* Readiness Checklist Card */}
      <div className="rounded-2xl border border-border/70 bg-surface-1 p-5 shadow-sm">
        <h4 className="font-display text-sm font-bold text-foreground">Rail Readiness Checklist</h4>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Stored credentials and server-authorized Store routing in the selected environment. Ready does not mean an external payment has settled.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* HitPay */}
          <div className="rounded-xl border border-border/60 bg-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">HitPay Gateway</span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider ${routingStatus("hitpay").color}`}>
                {routingStatus("hitpay").label}
              </span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1.5">
                {isHitPayConfigured ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>{activeMode === "live" ? "Live" : "Sandbox"} keys stored</span>
              </li>
              <li className="flex items-center gap-1.5">
                {settings.webhookUrl ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>Webhook URL mapped</span>
              </li>
              <li className="flex items-center gap-1.5">
                {isHitPayEnabled ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                <span>Global switch enabled</span>
              </li>
            </ul>
          </div>

          {/* DuitNow */}
          <div className="rounded-xl border border-border/60 bg-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">DuitNow QR + OCR</span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider ${routingStatus("duitnow").color}`}>
                {routingStatus("duitnow").label}
              </span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1.5">
                {activeQrUrl && isQrVerified ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>EMVCo verified QR active</span>
              </li>
              <li className="flex items-center gap-1.5">
                {activeMerchantName ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>Merchant payee name registered</span>
              </li>
              <li className="flex items-center gap-1.5">
                {isDuitNowEnabled ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                <span>Global switch enabled</span>
              </li>
            </ul>
          </div>

          {/* WhatsApp */}
          <div className="rounded-xl border border-border/60 bg-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">WhatsApp Direct</span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider ${routingStatus("whatsapp").color}`}>
                {routingStatus("whatsapp").label}
              </span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1.5">
                {isWaPhoneConfigured ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>Valid E.164 phone configured</span>
              </li>
              <li className="flex items-center gap-1.5">
                {cleanWhatsappDigits ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>Pre-filled chat template active</span>
              </li>
              <li className="flex items-center gap-1.5">
                {isWaEnabled ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                <span>Global switch enabled</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Store DuitNow QR Studio (T106) */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                Store DuitNow QR Studio
              </h3>
              <p className="text-xs text-muted-foreground">
                Upload and verify bank-standard PayNet / DuitNow static QR codes with checksum
                verification.
              </p>
            </div>
          </div>
          {activeQrUrl && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => removeMutation.mutate()}
              disabled={removeMutation.isPending}
              className="min-h-11 gap-1 self-start border-rose-500/30 px-3 text-xs text-rose-400 hover:bg-rose-500/10 sm:self-auto"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove QR</span>
            </Button>
          )}
        </div>

        {/* Live Active QR Display */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-white/[0.06] bg-surface-2 p-4">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Current Live QR
            </span>
            {activeQrUrl ? (
              <div className="mt-3 flex items-start gap-4">
                <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-border bg-white p-1.5 shadow-sm">
                  <img
                    src={activeQrUrl}
                    alt="Current DuitNow QR"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-foreground">
                    {activeMerchantName || "ILWIR SPORTS"}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {isQrVerified
                      ? "EMVCo Verified Merchant QR"
                      : "Unverified QR — re-upload to verify"}
                  </p>
                  <div className="pt-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        isQrVerified
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                          : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {readOnly || acceptancePaused
                        ? "Stored QR; availability unverified"
                        : isQrVerified
                          ? authority?.mode==="sandbox" ? "Live QR stored; Sandbox uses test QR" : "Verified Live QR stored"
                          : "Verification Needed"}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
                <QrCode className="h-8 w-8 text-muted-foreground/40" />
                <p className="mt-2 font-medium text-foreground">No QR code uploaded</p>
                <p className="text-[11px]">Upload a DuitNow image below to enable the rail</p>
              </div>
            )}
          </div>

          {/* Upload Dropzone */}
          <div className="rounded-xl border border-dashed border-border/80 bg-surface-1 p-4">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Upload New DuitNow QR
            </span>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelected}
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingQr}
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 flex min-h-32 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-border/60 bg-surface-2/60 p-6 text-center transition-colors hover:border-emerald-500/50 hover:bg-surface-2 disabled:opacity-60"
            >
              <UploadCloud className="h-8 w-8 text-emerald-400" />
              <p className="mt-2 text-xs font-semibold text-foreground">
                {uploadingQr ? "Uploading & Decoding…" : "Select DuitNow QR image"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">PNG, JPG, or WEBP up to 5 MB</p>
            </button>
          </div>
        </div>

        {/* Decoded QR Preview Card */}
        {qrPreview && (
          <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h4 className="font-display text-sm font-bold text-foreground">
                  Decoded QR Verification Preview
                </h4>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground"
                aria-label="Close QR preview"
                onClick={clearPreviewState}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
              {previewImageUrl && (
                <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-emerald-500/40 bg-white p-1.5 shadow-sm">
                  <img
                    src={previewImageUrl}
                    alt="Preview QR"
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <div className="flex-1 space-y-3 text-xs">
                <div>
                  <Label htmlFor="qr-payee-override" className="text-[11px] text-muted-foreground">
                    Decoded Payee Name (editable override):
                  </Label>
                  <Input
                    id="qr-payee-override"
                    value={previewAccountName}
                    onChange={(e) => setPreviewAccountName(e.target.value)}
                    placeholder={qrPreview.merchant_name || "ILWIR SPORTS SDN BHD"}
                    className="mt-1 min-h-11 font-display text-xs font-semibold text-foreground"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 pt-1 text-[11px] sm:grid-cols-2">
                  <div className="flex items-center gap-1.5">
                    {qrPreview.checks?.country_my ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-rose-400" />
                    )}
                    <span>Malaysia DuitNow Standard</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {qrPreview.checks?.crc_valid ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-rose-400" />
                    )}
                    <span>CRC Checksum Valid</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {qrPreview.checks?.emvco ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-rose-400" />
                    )}
                    <span>EMVCo Structure Valid</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {qrPreview.checks?.currency_myr ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-rose-400" />
                    )}
                    <span>Currency MYR (458)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-emerald-500/20 pt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={clearPreviewState}
                className="min-h-11 px-4 text-xs"
              >
                Discard
              </Button>
              <AsyncButton
                size="sm"
                onClick={() => confirmMutation.mutateAsync(qrPreview)}
                loading={confirmMutation.isPending}
                className="min-h-11 bg-emerald-600/90 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600"
              >
                Use this QR
              </AsyncButton>
            </div>
          </div>
        )}

        {/* Historical QRs List */}
        {historyList.length > 0 && (
          <div className="mt-5 border-t border-border/60 pt-4">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              QR Version History ({historyList.length})
            </span>
            <div className="mt-3 space-y-2">
              {historyList.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.04] bg-surface-2 p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-medium text-foreground">
                      {item.merchant_name || "Historical DuitNow QR"}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {item.activated_at
                        ? new Date(item.activated_at).toLocaleDateString("en-MY")
                        : "Archived"}
                    </span>
                    {item.active && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase text-emerald-400">
                        Active
                      </span>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => restoreMutation.mutate(item.id)}
                    disabled={restoreMutation.isPending || item.active}
                    className="min-h-11 gap-1 px-3 text-[11px]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{item.active ? "Current" : "Restore"}</span>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </fieldset>
  );
}

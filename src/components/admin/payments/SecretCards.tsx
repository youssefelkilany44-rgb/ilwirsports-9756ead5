import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Eye,
  EyeOff,
  Copy,
  Check,
  Lock,
  ArrowRightLeft,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyTextWithFallback } from "@/lib/clipboard";
import {
  saveHitpayCredentials,
  switchHitpayMode,
  HITPAY_GO_LIVE_CONFIRMATION,
} from "@/lib/hitpay-settings.functions";
import type { HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import { AsyncButton } from "@/components/ui/async-button";

interface SecretCardsProps {
  settings: HitpayAdminSettingsView;
}

export function SecretCards({ settings }: SecretCardsProps) {
  const qc = useQueryClient();
  const saveSecrets = useServerFn(saveHitpayCredentials);
  const switchMode = useServerFn(switchHitpayMode);

  // Form states - NEVER populated with saved secrets, cleared immediately on save
  const [sandboxApiKey, setSandboxApiKey] = useState("");
  const [sandboxSalt, setSandboxSalt] = useState("");
  const [sandboxStandbySalt, setSandboxStandbySalt] = useState("");
  const [showSandboxKey, setShowSandboxKey] = useState(false);
  const [showSandboxSalt, setShowSandboxSalt] = useState(false);
  const [showSandboxStandby, setShowSandboxStandby] = useState(false);

  const [liveApiKey, setLiveApiKey] = useState("");
  const [liveSalt, setLiveSalt] = useState("");
  const [liveStandbySalt, setLiveStandbySalt] = useState("");
  const [showLiveKey, setShowLiveKey] = useState(false);
  const [showLiveSalt, setShowLiveSalt] = useState(false);
  const [showLiveStandby, setShowLiveStandby] = useState(false);

  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [targetMode, setTargetMode] = useState<"sandbox" | "live">("sandbox");
  const [confirmPhrase, setConfirmPhrase] = useState("");

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      mode: "sandbox" | "live";
      api_key?: string;
      salt?: string;
      standby_salt?: string;
    }) => {
      return saveSecrets({ data: payload });
    },
    onSuccess: (_, vars) => {
      toast.success("Saved to encrypted vault");
      if (vars.mode === "sandbox") {
        setSandboxApiKey("");
        setSandboxSalt("");
        setSandboxStandbySalt("");
        setShowSandboxKey(false);
        setShowSandboxSalt(false);
        setShowSandboxStandby(false);
      } else {
        setLiveApiKey("");
        setLiveSalt("");
        setLiveStandbySalt("");
        setShowLiveKey(false);
        setShowLiveSalt(false);
        setShowLiveStandby(false);
      }
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save credentials");
    },
  });

  const switchModeMutation = useMutation({
    mutationFn: async (payload: { target: "sandbox" | "live"; confirm_phrase?: string }) => {
      return switchMode({ data: payload });
    },
    onSuccess: (_, vars) => {
      toast.success(`Active mode switched to ${vars.target.toUpperCase()}`);
      setDialogOpen(false);
      setConfirmPhrase("");
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to switch payment mode");
    },
  });

  const handleCopyWebhook = async (url: string) => {
    const ok = await copyTextWithFallback(url);
    if (ok) {
      setCopiedWebhook(true);
      toast.success("Webhook URL copied to clipboard");
      setTimeout(() => setCopiedWebhook(false), 2000);
    } else {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleSaveSandbox = async () => {
    const payload: { mode: "sandbox"; api_key?: string; salt?: string; standby_salt?: string } = {
      mode: "sandbox",
    };
    if (sandboxApiKey.trim()) payload.api_key = sandboxApiKey.trim();
    if (sandboxSalt.trim()) payload.salt = sandboxSalt.trim();
    if (sandboxStandbySalt.trim()) payload.standby_salt = sandboxStandbySalt.trim();

    if (!payload.api_key && !payload.salt && !payload.standby_salt) {
      toast.error("Enter at least one field to save");
      throw new Error("Enter at least one field to save");
    }
    await saveMutation.mutateAsync(payload);
  };

  const handleSaveLive = async () => {
    const payload: { mode: "live"; api_key?: string; salt?: string; standby_salt?: string } = {
      mode: "live",
    };
    if (liveApiKey.trim()) payload.api_key = liveApiKey.trim();
    if (liveSalt.trim()) payload.salt = liveSalt.trim();
    if (liveStandbySalt.trim()) payload.standby_salt = liveStandbySalt.trim();

    if (!payload.api_key && !payload.salt && !payload.standby_salt) {
      toast.error("Enter at least one field to save");
      throw new Error("Enter at least one field to save");
    }
    await saveMutation.mutateAsync(payload);
  };

  const openSwitchDialog = (newMode: "sandbox" | "live") => {
    if (newMode === "live" && !settings.liveReady) {
      toast.error("Save both Live Production API Key and Webhook Salt in the vault first.");
      return;
    }
    setTargetMode(newMode);
    setConfirmPhrase("");
    setDialogOpen(true);
  };

  const executeSwitchMode = async () => {
    if (targetMode === "live" && confirmPhrase.trim() !== HITPAY_GO_LIVE_CONFIRMATION) {
      const msg = `Type exactly "${HITPAY_GO_LIVE_CONFIRMATION}" to enable real money.`;
      toast.error(msg);
      throw new Error(msg);
    }
    await switchModeMutation.mutateAsync({
      target: targetMode,
      confirm_phrase: confirmPhrase.trim(),
    });
  };

  const currentMode = settings.active_mode ?? settings.mode;
  const webhookUrl =
    settings.webhook_urls?.[currentMode] ??
    settings.webhookUrl ??
    "https://ilwirsports.app/api/public/webhooks/hitpay";

  const sbSecrets = settings.secrets?.sandbox;
  const liveSecrets = settings.secrets?.live;

  const formatLast4 = (val?: string | null) => (val ? `****${val}` : "Not configured");

  return (
    <div className="space-y-5">
      {/* Active Mode Controller Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-foreground">
              HitPay Vault &amp; Gateway Mode
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                currentMode === "live"
                  ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border border-amber-500/30 bg-amber-500/10 text-amber-400"
              }`}
            >
              Current: {currentMode.toUpperCase()}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Isolated credentials for sandbox test harness and production settlement.
          </p>
        </div>

        <div className="flex flex-col items-start gap-1 sm:items-end">
          {currentMode === "sandbox" ? (
            <>
              <Button
                variant="default"
                size="sm"
                disabled={!settings.liveReady}
                onClick={() => openSwitchDialog("live")}
                className="min-h-11 gap-1.5 border border-emerald-500/40 bg-emerald-600/90 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600 disabled:opacity-50"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Switch to LIVE (Real Money)
              </Button>
              {!settings.liveReady && (
                <span className="text-[10px] text-amber-300/90">
                  Save Live API key &amp; salt below to unlock
                </span>
              )}
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openSwitchDialog("sandbox")}
              className="min-h-11 gap-1.5 border-amber-500/40 px-4 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Switch to SANDBOX (Test Mode)
            </Button>
          )}
        </div>
      </div>

      {/* Webhook Configuration Strip */}
      <div className="rounded-2xl border border-border/70 bg-surface-1 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Label className="text-xs font-semibold text-foreground">
              Production Webhook Endpoint
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Configure this exact URL in HitPay Dashboard &rarr; Settings &rarr; Webhook Endpoints.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded border border-border/60 bg-black/40 px-2.5 py-1.5 font-mono text-xs text-emerald-300">
              {webhookUrl}
            </code>
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 gap-1 px-3 text-xs"
              onClick={() => handleCopyWebhook(webhookUrl)}
            >
              {copiedWebhook ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy URL</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Dual Cards Grid: Sandbox & Live */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Sandbox Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-amber-500/20 bg-card p-5 shadow-sm">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-1.5 text-amber-400">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-foreground">Sandbox Vault</h4>
                  <p className="text-[10px] text-muted-foreground">Safe testing with dummy cards</p>
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                  settings.sandboxReady
                    ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                }`}
              >
                {settings.sandboxReady ? "Ready ✓" : "Needs Keys"}
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
                <span>Stored Status</span>
                <span className="font-mono text-foreground">
                  Saved Key: {formatLast4(sbSecrets?.key_last4)} | Saved Salt:{" "}
                  {formatLast4(sbSecrets?.salt_last4)}
                </span>
              </div>
              {sbSecrets?.standby_salt_last4 && (
                <div className="mt-1 flex items-center justify-between text-muted-foreground">
                  <span>Standby Salt</span>
                  <span className="font-mono text-foreground">
                    {formatLast4(sbSecrets.standby_salt_last4)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <Label htmlFor="sb-key" className="text-xs text-muted-foreground">
                  Update API Key
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="sb-key"
                    type={showSandboxKey ? "text" : "password"}
                    value={sandboxApiKey}
                    onChange={(e) => setSandboxApiKey(e.target.value)}
                    placeholder="Enter new sandbox API key…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSandboxKey(!showSandboxKey)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle sandbox key visibility"
                  >
                    {showSandboxKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="sb-salt" className="text-xs text-muted-foreground">
                  Update Webhook Salt
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="sb-salt"
                    type={showSandboxSalt ? "text" : "password"}
                    value={sandboxSalt}
                    onChange={(e) => setSandboxSalt(e.target.value)}
                    placeholder="Enter new sandbox salt…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSandboxSalt(!showSandboxSalt)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle sandbox salt visibility"
                  >
                    {showSandboxSalt ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="sb-standby" className="text-xs text-muted-foreground">
                  Standby Salt (Zero-Downtime Secret Rotation)
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="sb-standby"
                    type={showSandboxStandby ? "text" : "password"}
                    value={sandboxStandbySalt}
                    onChange={(e) => setSandboxStandbySalt(e.target.value)}
                    placeholder="Optional standby rotation salt…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSandboxStandby(!showSandboxStandby)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle sandbox standby salt visibility"
                  >
                    {showSandboxStandby ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3">
            <AsyncButton
              variant="outline"
              size="sm"
              onClick={handleSaveSandbox}
              loading={saveMutation.isPending && saveMutation.variables?.mode === "sandbox"}
              className="min-h-11 w-full border-amber-500/30 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
            >
              <Lock className="mr-1.5 h-3.5 w-3.5" />
              Save Sandbox Credentials
            </AsyncButton>
          </div>
        </div>

        {/* Live Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-card p-5 shadow-sm">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-400">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-foreground">
                    Live Production Vault
                  </h4>
                  <p className="text-[10px] text-muted-foreground">Real Malaysian Ringgit settlements</p>
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                  settings.liveReady
                    ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                {settings.liveReady ? "Live Ready ✓" : "Incomplete"}
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
                <span>Stored Status</span>
                <span className="font-mono text-foreground">
                  Saved Key: {formatLast4(liveSecrets?.key_last4)} | Saved Salt:{" "}
                  {formatLast4(liveSecrets?.salt_last4)}
                </span>
              </div>
              {liveSecrets?.standby_salt_last4 && (
                <div className="mt-1 flex items-center justify-between text-muted-foreground">
                  <span>Standby Salt</span>
                  <span className="font-mono text-foreground">
                    {formatLast4(liveSecrets.standby_salt_last4)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <Label htmlFor="live-key" className="text-xs text-muted-foreground">
                  Update Production API Key
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="live-key"
                    type={showLiveKey ? "text" : "password"}
                    value={liveApiKey}
                    onChange={(e) => setLiveApiKey(e.target.value)}
                    placeholder="Enter production API key…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLiveKey(!showLiveKey)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle live key visibility"
                  >
                    {showLiveKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="live-salt" className="text-xs text-muted-foreground">
                  Update Production Webhook Salt
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="live-salt"
                    type={showLiveSalt ? "text" : "password"}
                    value={liveSalt}
                    onChange={(e) => setLiveSalt(e.target.value)}
                    placeholder="Enter production salt…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLiveSalt(!showLiveSalt)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle live salt visibility"
                  >
                    {showLiveSalt ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="live-standby" className="text-xs text-muted-foreground">
                  Standby Salt (Zero-Downtime Secret Rotation)
                </Label>
                <div className="relative mt-1">
                  <Input
                    id="live-standby"
                    type={showLiveStandby ? "text" : "password"}
                    value={liveStandbySalt}
                    onChange={(e) => setLiveStandbySalt(e.target.value)}
                    placeholder="Optional standby rotation salt…"
                    className="min-h-11 pr-11 font-mono text-xs"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLiveStandby(!showLiveStandby)}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Toggle live standby salt visibility"
                  >
                    {showLiveStandby ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3">
            <AsyncButton
              variant="default"
              size="sm"
              onClick={handleSaveLive}
              loading={saveMutation.isPending && saveMutation.variables?.mode === "live"}
              className="min-h-11 w-full bg-emerald-600/90 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600"
            >
              <Lock className="mr-1.5 h-3.5 w-3.5" />
              Save Live Production Credentials
            </AsyncButton>
          </div>
        </div>
      </div>

      {/* Mode Switch Safety Confirmation Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md border-border bg-[#11151D] text-foreground">
          <DialogHeader>
            <div className="flex items-center gap-2 text-rose-400">
              <ShieldAlert className="h-5 w-5" />
              <DialogTitle className="text-lg font-bold">
                {targetMode === "live" ? "Switch to Live Real Money?" : "Switch to Test Sandbox?"}
              </DialogTitle>
            </div>
            <DialogDescription className="mt-2 text-xs text-muted-foreground">
              {targetMode === "live" ? (
                <>
                  Switching to <strong>LIVE</strong> routes customer checkouts to the live HitPay
                  gateway and charges real bank accounts. To confirm you intend to activate live
                  settlement, type the exact phrase below.
                </>
              ) : (
                <>
                  Switching to <strong>SANDBOX</strong> routes payments to HitPay test sandbox. Live
                  customers will not be charged.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {targetMode === "live" && (
            <div className="mt-3 space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <AlertTriangle className="h-4 w-4" />
                <span>Confirmation Phrase Required</span>
              </div>
              <p className="text-[11px] text-rose-200/90">
                Type{" "}
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-bold text-rose-300">
                  {HITPAY_GO_LIVE_CONFIRMATION}
                </code>{" "}
                to unlock:
              </p>
              <Input
                aria-label="Confirmation phrase"
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder={HITPAY_GO_LIVE_CONFIRMATION}
                className="min-h-11 font-mono text-xs uppercase"
              />
            </div>
          )}

          <DialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 px-4"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <AsyncButton
              variant={targetMode === "live" ? "destructive" : "default"}
              size="sm"
              className="min-h-11 px-4"
              onClick={executeSwitchMode}
              loading={switchModeMutation.isPending}
              disabled={
                targetMode === "live" &&
                (!settings.liveReady || confirmPhrase.trim() !== HITPAY_GO_LIVE_CONFIRMATION)
              }
            >
              {targetMode === "live" ? "Confirm & GO LIVE" : "Switch to Sandbox"}
            </AsyncButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

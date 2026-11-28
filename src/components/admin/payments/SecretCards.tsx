import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { KeyRound, ShieldAlert, ShieldCheck, Eye, EyeOff, Copy, Check, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyTextWithFallback } from "@/lib/clipboard";
import { saveHitpayCredentials } from "@/lib/hitpay-settings.functions";
import {
  getInitialSandboxSetupAccess,
  copyExistingSandboxCredentials,
  saveInitialSandboxCredentials,
} from "@/lib/store/initial-sandbox-setup.functions";
import { authBoot } from "@/lib/auth-boot";
import { SANDBOX_ADOPTION_PHRASE } from "@/lib/store/initial-sandbox-setup";
import type { HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import { AsyncButton } from "@/components/ui/async-button";

interface SecretCardsProps {
  settings: HitpayAdminSettingsView;
  scope: string;
  recovery?: boolean;
  acceptancePaused?: boolean;
  suspended?: boolean;
  revision?: string | null;
}

export function SecretCards({ settings, scope, recovery = false, acceptancePaused = false, suspended = false, revision = null }: SecretCardsProps) {
  const qc = useQueryClient();
  const saveSecrets = useServerFn(saveHitpayCredentials);
  const loadSetup = useServerFn(getInitialSandboxSetupAccess);
  const copySetup = useServerFn(copyExistingSandboxCredentials);
  const saveSetup = useServerFn(saveInitialSandboxCredentials);
  const actorIsCurrent = () => {
    const a = authBoot.getState();
    return (
      a.authConfirmed &&
      !!a.user &&
      a.session?.user.id === a.user.id &&
      a.user.id + ":" + a.actorRevision === scope
    );
  };
  const setup = useQuery({
    queryKey: ["initial-sandbox-setup-v2", scope],
    queryFn: () => loadSetup(),
    enabled: recovery,
    retry: false,
    throwOnError: false,
    placeholderData: undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: true,
    refetchInterval: false,
    meta: { errorToastHandledLocally: true },
  });
  const setupVerified = setup.isSuccess && setup.fetchStatus === "idle" && !setup.isPlaceholderData;
  const canSaveSandbox = !suspended && (!recovery || (setupVerified && setup.data === "manual_ready"));
  const canCopySandbox = !suspended && recovery && setupVerified && setup.data === "existing_environment_pair";
  const canSaveLive = !suspended && !recovery;
  const [copyConfirmation, setCopyConfirmation] = useState("");
  const refreshSetup = () => {
    void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
    void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
    void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
    void qc.invalidateQueries({ queryKey: ["initial-sandbox-setup-v1", scope] });
    void qc.invalidateQueries({ queryKey: ["initial-sandbox-setup-v2", scope] });
  };
  const copyMutation = useMutation({
    mutationFn: async () => {
      if (!actorIsCurrent() || !canCopySandbox || copyConfirmation !== SANDBOX_ADOPTION_PHRASE)
        throw Error("Sandbox copy access or confirmation changed. Retry verification.");
      const saved = await copySetup({ data: { confirm_phrase: SANDBOX_ADOPTION_PHRASE } });
      if (saved !== true) throw Error("Sandbox copy could not be verified. Check stored status.");
      return saved;
    },
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      if (!actorIsCurrent()) return;
      setCopyConfirmation("");
      toast.success("Existing Sandbox credentials copied to Vault; payments remain paused");
      refreshSetup();
    },
    onError: () => {
      if (!actorIsCurrent()) return;
      setCopyConfirmation("");
      refreshSetup();
      toast.error("Sandbox copy was not verified. Check stored status before retrying.");
    },
  });
  const handleCopySandbox = async () => {
    try {
      await copyMutation.mutateAsync();
    } finally {
      copyMutation.reset();
    }
  };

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
  const [editingRevision, setEditingRevision] = useState<string | null>(revision);
  const draftDirty = Boolean(sandboxApiKey || sandboxSalt || sandboxStandbySalt || liveApiKey || liveSalt || liveStandbySalt);
  useEffect(() => { if (!draftDirty) setEditingRevision(revision); }, [revision, draftDirty]);

  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      mode: "sandbox" | "live";
      api_key?: string;
      salt?: string;
      standby_salt?: string;
    }) => {
      if (suspended || !actorIsCurrent()) throw Error("Payment configuration changed. Reopen settings.");
      if (recovery) {
        if (payload.mode !== "sandbox" || !canSaveSandbox || !payload.api_key || !payload.salt)
          throw Error("Initial Sandbox setup requires both credentials and verified setup access.");
        return saveSetup({
          data: {
            api_key: payload.api_key,
            salt: payload.salt,
            standby_salt: payload.standby_salt,
          },
        });
      }
      if (!editingRevision || revision !== editingRevision) {
        throw Error("Payment credentials changed in another admin session. Refresh and review before saving.");
      }
      return saveSecrets({ data: { ...payload, expected_revision: editingRevision } });
    },
    retry: false,
    gcTime: 0,
    onSuccess: (_, vars) => {
      if (!actorIsCurrent()) return;
      toast.success(
        recovery
          ? "Initial Sandbox credentials saved to Vault; payments remain paused"
          : "Saved to encrypted vault",
      );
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
      refreshSetup();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save credentials");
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
    if (!canSaveSandbox || !actorIsCurrent()) throw Error("Sandbox setup is unavailable.");
    const payload: { mode: "sandbox"; api_key?: string; salt?: string; standby_salt?: string } = {
      mode: "sandbox",
    };
    if (sandboxApiKey.trim()) payload.api_key = sandboxApiKey.trim();
    if (sandboxSalt.trim()) payload.salt = sandboxSalt.trim();
    if (sandboxStandbySalt.trim()) payload.standby_salt = sandboxStandbySalt.trim();

    if (recovery && (!payload.api_key || !payload.salt))
      throw Error("Enter both the Sandbox API key and signing salt.");
    if (!payload.api_key && !payload.salt && !payload.standby_salt) {
      toast.error("Enter at least one field to save");
      throw new Error("Enter at least one field to save");
    }
    try {
      await saveMutation.mutateAsync(payload);
    } finally {
      saveMutation.reset();
    }
  };

  const handleSaveLive = async () => {
    if (!canSaveLive || !actorIsCurrent()) throw Error("Live credential changes are paused.");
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
    try {
      await saveMutation.mutateAsync(payload);
    } finally {
      saveMutation.reset();
    }
  };

  const currentMode = settings.active_mode ?? settings.mode;
  const webhookUrl =
    settings.webhook_urls?.[currentMode] ??
    settings.webhookUrl ??
    "https://ilwirsports.app/api/public/webhooks/hitpay";

  const sbSecrets = settings.secrets?.sandbox;
  const liveSecrets = settings.secrets?.live;
  // Stored masks establish presence, not provider readiness.
  const setupCompleted = setupVerified && setup.data === "not_eligible" &&
    !!sbSecrets?.key_last4 && !!sbSecrets?.salt_last4;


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

        <p className="text-xs text-muted-foreground">
          {recovery
            ? "Mode changes remain paused. Initial Sandbox setup does not activate payments."
            : "Use Verified payment configuration above for a revision-bound mode change."}
        </p>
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

      {recovery && (
        <div className="space-y-3 rounded-xl border border-amber-500/30 p-4 text-sm">
          <p role="status" className="text-foreground">
            {setup.isFetching
              ? "Checking initial Sandbox setup access..."
              : setup.isError || setup.data === "database_unavailable"
                ? "Sandbox setup database verification failed. No credential change is allowed."
                : setupCompleted
                  ? "Sandbox credentials are already stored in the Vault. Provider acceptance is not verified; configuration recovery is still required."
                  : setup.data === "manual_ready"
                  ? "Enter both missing Sandbox credentials. They will be saved once, atomically, without changing the gateway mode or enabling payments."
                  : setup.data === "existing_environment_pair"
                    ? "Existing Sandbox environment credentials detected. You may explicitly copy the same pair into the empty Vault; environment secrets and webhook endpoint salts stay unchanged."
                    : setup.data === "environment_conflict"
                      ? "Sandbox environment credentials are incomplete or ambiguous. Reconcile the configured Sandbox API pair before attempting setup. Do not delete webhook secrets."
                      : "Initial Sandbox setup is unavailable for the current database configuration. Live credentials and other changes remain protected."}
          </p>
          {setup.data === "existing_environment_pair" && !setup.isError && (
            <div className="space-y-2">
              <Label htmlFor="sandbox-copy-confirmation">Sandbox copy confirmation</Label>
              <p className="break-words text-xs text-muted-foreground">
                Type {SANDBOX_ADOPTION_PHRASE} to copy the existing pair without changing its values
                or activating payments.
              </p>
              <Input
                id="sandbox-copy-confirmation"
                value={copyConfirmation}
                onChange={(e) => setCopyConfirmation(e.target.value)}
                disabled={copyMutation.isPending}
                autoComplete="off"
                className="min-h-11"
              />
              <AsyncButton
                type="button"
                variant="outline"
                disabled={
                  !canCopySandbox ||
                  copyConfirmation !== SANDBOX_ADOPTION_PHRASE ||
                  saveMutation.isPending
                }
                loading={copyMutation.isPending}
                onClick={handleCopySandbox}
                className="min-h-11 w-full sm:w-auto"
              >
                Copy existing Sandbox credentials
              </AsyncButton>
            </div>
          )}
          {!setupCompleted && (
              <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={setup.isFetching || copyMutation.isPending || saveMutation.isPending}
            onClick={() => void setup.refetch()}
          >
            Retry Sandbox setup
          </Button>
            )}
        </div>
      )}
      {/* Dual Cards Grid: Sandbox & Live */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Sandbox Card */}
        <fieldset
          disabled={!canSaveSandbox || saveMutation.isPending}
          className="min-w-0 flex flex-col justify-between rounded-2xl border border-amber-500/20 bg-card p-5 shadow-sm"
        >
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
                  !recovery && !acceptancePaused && settings.mode === "sandbox" && settings.sandboxReady
                    ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                }`}
              >
                {recovery
                  ? "Provider unverified"
                  : settings.sandboxReady
                    ? (!acceptancePaused && settings.mode === "sandbox" ? "Sandbox enabled" : "Credentials stored")
                    : "Needs Keys"}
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
                    {showSandboxStandby ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3">
            <AsyncButton
              variant="outline"
              size="sm"
              disabled={!canSaveSandbox}
              onClick={handleSaveSandbox}
              loading={saveMutation.isPending && saveMutation.variables?.mode === "sandbox"}
              className="min-h-11 w-full border-amber-500/30 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
            >
              <Lock className="mr-1.5 h-3.5 w-3.5" />
              Save Sandbox Credentials
            </AsyncButton>
          </div>
        </fieldset>

        {/* Live Card */}
        <fieldset
          disabled={!canSaveLive || saveMutation.isPending}
          className="min-w-0 flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-card p-5 shadow-sm"
        >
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
                  <p className="text-[10px] text-muted-foreground">
                    Real Malaysian Ringgit settlements
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                  !recovery && !acceptancePaused && settings.mode === "live" && settings.liveReady
                    ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                {recovery
                  ? "Provider unverified"
                  : settings.liveReady
                    ? (!acceptancePaused && settings.mode === "live" ? "Live enabled" : "Credentials stored")
                    : "Incomplete"}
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
              disabled={!canSaveLive}
              onClick={handleSaveLive}
              loading={saveMutation.isPending && saveMutation.variables?.mode === "live"}
              className="min-h-11 w-full bg-emerald-600/90 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600"
            >
              <Lock className="mr-1.5 h-3.5 w-3.5" />
              Save Live Production Credentials
            </AsyncButton>
          </div>
        </fieldset>
      </div>
    </div>
  );
}

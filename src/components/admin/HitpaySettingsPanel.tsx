/**
 * C2-05 · HitPay settings for /admin/payments.
 *
 * Owner rules this panel enforces in the UI, with the server enforcing them again:
 *  - Keys and salts are WRITE-ONLY. A saved value is never shown; the panel shows "Saved", a last-four fragment
 *    for API keys only, the date, and who saved it.
 *  - Switching to live needs the exact phrase GO LIVE, saved live keys and a passing live check (server side).
 *  - Switching back to sandbox is one tap and needs no phrase.
 *  - Every state is designed: loading, error with retry, empty deliveries, saved, refused.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getHitpayAdminSettings,
  HITPAY_GO_LIVE_CONFIRMATION,
  saveHitpayKeyOrSalt,
  switchHitpayMode,
} from "@/lib/hitpay-settings.functions";
import type { HitpayAdminSlotView, HitpayAdminSettingsView, HitpaySettingsSlot } from "@/lib/hitpay-settings.server";

export const HITPAY_SETTINGS_QUERY_KEY = ["admin-hitpay-settings"] as const;

const SLOT_ROWS: Array<{ slot: HitpaySettingsSlot; label: string; kind: "key" | "salt"; hint: string }> = [
  {
    slot: "sandbox_api_key",
    label: "Sandbox API key",
    kind: "key",
    hint: "HitPay dashboard, sandbox account: Settings, Payment Gateway, API Keys.",
  },
  {
    slot: "sandbox_salt",
    label: "Sandbox salt",
    kind: "salt",
    hint: "The sandbox salt for the same HitPay account. Used to verify webhooks.",
  },
  {
    slot: "live_api_key",
    label: "Live API key",
    kind: "key",
    hint: "HitPay dashboard, live account: Settings, Payment Gateway, API Keys.",
  },
  {
    slot: "live_salt",
    label: "Live salt",
    kind: "salt",
    hint: "The live salt for the same live HitPay account. Used to verify webhooks.",
  },
];

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "" : dateFormat.format(parsed);
}

/** Server refusals are fixed sentences. Anything that looks like raw JSON or a stack gets a generic line. */
function messageOf(error: unknown): string {
  if (error instanceof Error && error.message && !/^[\[{]/.test(error.message.trim())) {
    return error.message;
  }
  return "Something went wrong. Try again in a minute.";
}

/** Presence only. A key shows its last four characters; a salt shows no fragment at all. */
function describeSlot(state: HitpayAdminSlotView, kind: "key" | "salt"): string {
  if (!state.set) return "Not saved yet";
  const parts = ["Saved"];
  if (kind === "key" && state.last4) parts.push(`ends in ••••${state.last4}`);
  const when = formatDate(state.setAt);
  if (when) parts.push(`updated ${when}`);
  parts.push(`by ${state.setBy ?? "an admin"}`);
  return parts.join(" · ");
}

export function HitpaySettingsPanel() {
  const qc = useQueryClient();
  const load = useServerFn(getHitpayAdminSettings);
  const save = useServerFn(saveHitpayKeyOrSalt);
  const switchMode = useServerFn(switchHitpayMode);

  const [drafts, setDrafts] = useState<Partial<Record<HitpaySettingsSlot, string>>>({});
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const { data, isLoading, isError, refetch } = useQuery<HitpayAdminSettingsView>({
    queryKey: HITPAY_SETTINGS_QUERY_KEY,
    queryFn: () => load(),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });

  const saveMut = useMutation({
    mutationFn: (input: { slot: HitpaySettingsSlot; value: string }) => save({ data: input }),
    onSuccess: (_result, vars) => {
      setDrafts((current) => ({ ...current, [vars.slot]: "" }));
      toast.success("Saved. The value is not shown again.");
      refresh();
    },
    onError: (error) => toast.error(messageOf(error)),
  });

  const modeMut = useMutation({
    mutationFn: (input: { mode: "sandbox" | "live"; confirmation: string }) => switchMode({ data: input }),
    onSuccess: (result) => {
      setGoLiveOpen(false);
      setConfirmText("");
      toast.success(
        result.mode === "live"
          ? "HitPay is now LIVE. Real payments will be taken."
          : "HitPay is back in sandbox. No real payments will be taken.",
      );
      refresh();
    },
    onError: (error) => toast.error(messageOf(error)),
  });

  if (isLoading) {
    return (
      <section aria-busy="true" className="rounded-2xl border border-border bg-card p-4 text-sm text-mist">
        Loading HitPay settings…
      </section>
    );
  }

  if (isError || !data) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <p className="text-sm text-rose-300" role="alert">
          HitPay settings could not be loaded. Nothing was changed.
        </p>
        <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => refetch()}>
          Try again
        </Button>
      </section>
    );
  }

  const isLive = data.mode === "live";
  const sandboxSwitchPending = modeMut.isPending && modeMut.variables?.mode === "sandbox";
  const liveSwitchPending = modeMut.isPending && modeMut.variables?.mode === "live";

  return (
    <section aria-labelledby="hitpay-settings-title" className="space-y-4">
      <header>
        <h2 id="hitpay-settings-title" className="font-display text-2xl font-bold text-pearl">
          HitPay payments
        </h2>
        <p className="mt-1 text-sm text-mist">
          Switch between sandbox and live, and save the keys here. Saved values are write-only: you will see that a
          key is saved, never the key itself.
        </p>
      </header>

      <div
        className={`rounded-2xl border p-4 ${
          isLive ? "border-red-500/60 bg-red-950/30" : "border-border bg-card"
        }`}
      >
        <p className="text-xs uppercase tracking-wide text-mist">Current mode</p>
        <p className={`mt-1 font-display text-2xl font-bold ${isLive ? "text-red-300" : "text-pearl"}`}>
          {isLive ? "LIVE: real money" : "Sandbox: test payments"}
        </p>
        <p className="mt-1 text-sm text-mist">
          {data.modeSource === "settings"
            ? `Set in admin payments${data.modeUpdatedAt ? ` on ${formatDate(data.modeUpdatedAt)}` : ""}${
                data.modeUpdatedBy ? ` by ${data.modeUpdatedBy}` : ""
              }.`
            : "Still decided by the server environment (HITPAY_MODE). Switch once here to take over."}
        </p>
        <p className="mt-1 text-sm text-mist">
          {data.liveReady
            ? "Live key and salt are saved."
            : "Live key and salt are not both saved yet. Save both before switching to live."}
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          {isLive ? (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => modeMut.mutate({ mode: "sandbox", confirmation: "" })}
              disabled={modeMut.isPending}
            >
              {sandboxSwitchPending ? "Switching…" : "Switch back to sandbox"}
            </Button>
          ) : goLiveOpen ? (
            <div className="w-full space-y-3">
              <p className="text-sm text-pearl">
                Real payments will be taken once you switch. Type <strong>{HITPAY_GO_LIVE_CONFIRMATION}</strong> to
                confirm.
              </p>
              <label className="block text-sm text-mist" htmlFor="hitpay-go-live-confirm">
                Confirmation
              </label>
              <Input
                id="hitpay-go-live-confirm"
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="min-h-11"
              />
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={confirmText !== HITPAY_GO_LIVE_CONFIRMATION || modeMut.isPending || !data.liveReady}
                  onClick={() => modeMut.mutate({ mode: "live", confirmation: confirmText })}
                >
                  {liveSwitchPending ? "Checking the live key…" : "Switch to live"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    setGoLiveOpen(false);
                    setConfirmText("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setGoLiveOpen(true)}
              disabled={!data.liveReady}
            >
              Switch to live…
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-display text-lg font-semibold text-pearl">Keys and salts</h3>
        <ul className="mt-3 space-y-4">
          {SLOT_ROWS.map((row) => {
            const state = data.slots[row.slot];
            const draft = drafts[row.slot] ?? "";
            return (
              <li key={row.slot} className="space-y-2">
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-semibold text-pearl">{row.label}</span>
                  <span className="text-xs text-mist">{describeSlot(state, row.kind)}</span>
                  <span className="text-xs text-mist">{row.hint}</span>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="password"
                    aria-label={`${row.label} value`}
                    placeholder={state.set ? "Paste a new value to replace it" : "Paste the value from HitPay"}
                    value={draft}
                    onChange={(event) => setDrafts((current) => ({ ...current, [row.slot]: event.target.value }))}
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className="min-h-11"
                  />
                  <Button
                    type="button"
                    className="min-h-11 sm:min-w-28"
                    disabled={draft.trim().length === 0 || saveMut.isPending}
                    onClick={() => saveMut.mutate({ slot: row.slot, value: draft.trim() })}
                  >
                    {saveMut.isPending && saveMut.variables?.slot === row.slot ? "Saving…" : "Save"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-display text-lg font-semibold text-pearl">Webhook endpoint</h3>
        <p className="mt-1 text-sm text-mist">
          Add this URL in the HitPay dashboard for each account (sandbox now; live before you switch to live).
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input readOnly value={data.webhookUrl} aria-label="Webhook URL" className="min-h-11 font-mono text-xs" />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 sm:min-w-28"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(data.webhookUrl);
                toast.success("Webhook URL copied.");
              } catch {
                toast.error("Copy did not work. Select the URL and copy it by hand.");
              }
            }}
          >
            Copy
          </Button>
        </div>

        <h4 className="mt-5 text-sm font-semibold text-pearl">Last five deliveries (status only)</h4>
        {data.recentDeliveries.length === 0 ? (
          <p className="mt-2 text-sm text-mist">No deliveries yet. They appear here after HitPay sends its first webhook.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {data.recentDeliveries.map((delivery, index) => (
              <li key={`${delivery.at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-mist">{formatDate(delivery.at)}</span>
                <span className="text-pearl">{delivery.eventType ?? "event"}</span>
                <span className={delivery.signatureValid ? "text-emerald-300" : "text-rose-300"}>
                  {delivery.signatureValid ? "Signature OK" : "Signature refused"}
                </span>
                <span className="font-mono text-xs text-mist">HTTP {delivery.httpStatus ?? "n/a"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

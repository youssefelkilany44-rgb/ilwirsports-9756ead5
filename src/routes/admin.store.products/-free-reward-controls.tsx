import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getFreeProductRewardPolicy,
  manageFreeProductRewardPolicy,
} from "@/lib/store/free-reward.functions";
import {
  freeRewardPolicySchema,
  type FreeRewardPolicy,
  type FreeRewardPolicyResult,
} from "@/lib/store/free-reward-policy";

// Unknown costs belong only to the editable form. The command schema still
// requires an explicitly supplied, whole-cent number before anything is sent.
type RewardTargetDraft = Omit<FreeRewardPolicy["targets"][number], "unit_cost_cents"> & {
  unit_cost_cents: number | null;
};
type RewardPolicyDraft = Omit<FreeRewardPolicy, "targets"> & { targets: RewardTargetDraft[] };

const initial: RewardPolicyDraft = {
  enabled: false,
  percent: 5,
  expiry_days: 21,
  currency: "MYR",
  min_margin_bps: 0,
  targets: [],
  cost_evidence: "",
};
const unknownCostMessage =
  "Enter an approved unit cost for every target before previewing or approving this reward policy. Enter 0 only when the verified cost is zero.";
const hasUnknownCosts = (policy: RewardPolicyDraft) =>
  policy.targets.some((target) => target.unit_cost_cents === null);

export function FreeRewardControls({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<RewardPolicyDraft | null>(null);
  const [preview, setPreview] = useState<Extract<
    FreeRewardPolicyResult,
    { state: "preview" }
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [approval, setApproval] = useState("");
  const read = useServerFn(getFreeProductRewardPolicy);
  const write = useServerFn(manageFreeProductRewardPolicy);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["free-reward-policy", productId],
    queryFn: () => read({ data: { source_product_id: productId } }),
    enabled: open,
  });
  const saved = query.data;
  const policy: RewardPolicyDraft =
    edit ??
    (saved
      ? freeRewardPolicySchema.parse({
          enabled: saved.enabled,
          percent: saved.percent,
          expiry_days: saved.expiry_days,
          currency: saved.currency,
          min_margin_bps: saved.min_margin_bps,
          targets: saved.targets,
          cost_evidence: saved.cost_evidence,
        })
      : initial);
  const costReviewBlocked =
    hasUnknownCosts(policy) || (preview !== null && hasUnknownCosts(preview.proposed));
  const costHelpId = `free-reward-cost-help-${productId}`;
  const change = (patch: Partial<RewardPolicyDraft>) => {
    setEdit({ ...policy, ...patch });
    setPreview(null);
    setApproval("");
  };

  async function submit(confirm: boolean) {
    if (busy) return;
    const proposed = confirm && preview ? preview.proposed : policy;
    if (hasUnknownCosts(proposed)) {
      setMessage(unknownCostMessage);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await write({
        data:
          confirm && preview
            ? {
                source_product_id: productId,
                policy: preview.proposed,
                expected_revision: preview.expected_revision,
                confirm_token: preview.confirm_token,
                ...(preview.proposed.enabled ? { approval: "APPROVE REWARD COSTS" as const } : {}),
              }
            : {
                source_product_id: productId,
                policy: freeRewardPolicySchema.parse(proposed),
              },
      });
      if (result.state === "preview") {
        setPreview(result);
      } else {
        setMessage("Audit " + result.audit_id + " / read-back " + result.read_back);
        setPreview(null);
        setEdit(null);
        setApproval("");
        await qc.invalidateQueries({ queryKey: ["free-reward-policy", productId] });
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Operation unavailable. Reconcile before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-border p-3 text-xs">
      <button
        type="button"
        className="font-semibold underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Free-to-paid reward {open ? "-" : "+"}
      </button>
      {open && (
        <>
          {query.isLoading && <p>Reading reward policy...</p>}
          {query.isError && (
            <p role="alert">
              Admin access or policy unavailable.{" "}
              <button type="button" onClick={() => void query.refetch()}>
                Retry
              </button>
            </p>
          )}
          {query.isSuccess && (
            <>
              <p>
                One account-bound reward per customer; no stacking or retroactive grants. Costs must
                be verified by the owner. Policy changes apply to future grants only. Issued grants
                keep their original discount, expiry, eligible variants, approved costs and retained
                margin terms. Disabling stops future grants without changing issued terms.
              </p>
              <fieldset disabled={busy || !!preview} className="space-y-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={policy.enabled}
                    onChange={(event) => change({ enabled: event.target.checked })}
                  />{" "}
                  Enable for future eligible free claims
                </label>
                <label className="block">
                  Discount{" "}
                  <select
                    value={policy.percent}
                    onChange={(event) => change({ percent: Number(event.target.value) as 5 | 10 })}
                  >
                    <option value={5}>5%</option>
                    <option value={10}>10%</option>
                  </select>
                </label>
                <label className="block">
                  Expiry (days){" "}
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={policy.expiry_days}
                    onChange={(event) => change({ expiry_days: Number(event.target.value) })}
                  />
                </label>
                <label className="block">
                  Currency{" "}
                  <input
                    maxLength={3}
                    value={policy.currency}
                    onChange={(event) => change({ currency: event.target.value.toUpperCase() })}
                  />
                </label>
                <label className="block">
                  Minimum retained margin (basis points; 1000 = 10%){" "}
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={policy.min_margin_bps}
                    onChange={(event) => change({ min_margin_bps: Number(event.target.value) })}
                  />
                </label>
                <label className="block">
                  Cost evidence / approved calculation reference{" "}
                  <input
                    className="w-full"
                    maxLength={250}
                    value={policy.cost_evidence}
                    onChange={(event) => change({ cost_evidence: event.target.value })}
                  />
                </label>
                {policy.targets.map((target, index) => (
                  <div className="grid gap-1 rounded border p-2" key={index}>
                    <label>
                      Target paid variant ID
                      <input
                        className="w-full"
                        value={target.variant_id}
                        onChange={(event) =>
                          change({
                            targets: policy.targets.map((item, position) =>
                              position === index
                                ? { ...item, variant_id: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Approved unit cost in cents
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={target.unit_cost_cents ?? ""}
                        aria-invalid={target.unit_cost_cents === null}
                        aria-describedby={target.unit_cost_cents === null ? costHelpId : undefined}
                        onChange={(event) => {
                          const value = event.target.value.trim();
                          const cost = value === "" ? null : Number(value);
                          change({
                            targets: policy.targets.map((item, position) =>
                              position === index ? { ...item, unit_cost_cents: cost } : item,
                            ),
                          });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        change({
                          targets: policy.targets.filter((_, position) => position !== index),
                        })
                      }
                    >
                      Remove target
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={policy.targets.length >= 50}
                  onClick={() =>
                    change({
                      targets: [...policy.targets, { variant_id: "", unit_cost_cents: null }],
                    })
                  }
                >
                  Add target variant
                </button>
              </fieldset>
              {costReviewBlocked && (
                <p id={costHelpId} role="alert">
                  {unknownCostMessage}
                </p>
              )}
              {!preview && (
                <button
                  type="button"
                  disabled={busy || !edit || costReviewBlocked}
                  className="rounded border px-3 py-2"
                  onClick={() => void submit(false)}
                >
                  Preview policy
                </button>
              )}
              {preview && (
                <div className="space-y-2">
                  <p role="alert">{preview.warning}</p>
                  <p>
                    Proposed {preview.proposed.enabled ? "enabled" : "disabled"},{" "}
                    {preview.proposed.percent}%, {preview.proposed.expiry_days} days,{" "}
                    {preview.proposed.targets.length} target(s).
                  </p>
                  {preview.proposed.enabled && (
                    <label className="block">
                      Type APPROVE REWARD COSTS to confirm{" "}
                      <input
                        className="w-full"
                        value={approval}
                        onChange={(event) => setApproval(event.target.value)}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={
                      busy ||
                      costReviewBlocked ||
                      (preview.proposed.enabled && approval !== "APPROVE REWARD COSTS")
                    }
                    onClick={() => void submit(true)}
                  >
                    Confirm policy
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPreview(null);
                      setApproval("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </>
          )}
          {message && (
            <p role="status" className="break-all">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}

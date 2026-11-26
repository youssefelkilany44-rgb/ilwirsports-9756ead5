import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listProducts } from "@/lib/admin.functions";
import { listCollections } from "@/lib/store-admin.functions";
import {
  getFreeProductRewardPolicy,
  manageFreeProductRewardPolicy,
  resolveFreeProductRewardScope,
} from "@/lib/store/free-reward.functions";
import {
  freeRewardPolicySchema,
  freeRewardPolicyResultSchema,
  freeRewardPolicyFromRecord,
  freeRewardRecordSchema,
  freeRewardScopeResolveSchema,
  freeRewardScopeResolutionSchema,
  freeRewardUnitCostSchema,
  type FreeRewardPolicy,
  type FreeRewardPolicyDraft,
  type FreeRewardPolicyResult,
  type FreeRewardScopeSelectors,
  type FreeRewardScopeResolution,
} from "@/lib/store/free-reward-policy";
import { FreeRewardError, freeRewardErrorDetails } from "@/lib/store/free-reward-errors";

type Preview = Extract<FreeRewardPolicyResult, { state: "preview" }>;
type Receipt = Extract<FreeRewardPolicyResult, { state: "confirmed" }>;
const initial: FreeRewardPolicyDraft = {
  enabled: false,
  percent: 5,
  expiry_days: 21,
  currency: "MYR",
  min_margin_bps: 0,
  targets: [],
  cost_evidence: "",
};
const emptySelectors: FreeRewardScopeSelectors = {
  version: 1,
  product_ids: [],
  collection_ids: [],
};
const unknownCostMessage =
  "Enter an approved unit cost for every target before previewing or approving this reward policy. Enter 0 only when the verified cost is zero.";
const validCosts = (policy: FreeRewardPolicyDraft) =>
  policy.targets.every(
    (target) => freeRewardUnitCostSchema.safeParse(target.unit_cost_cents).success,
  );
const inputClass = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const actionClass =
  "rounded-md border border-border px-3 py-2 font-medium disabled:cursor-not-allowed disabled:opacity-50";

// ProductDialog can keep this control mounted while changing products. The key
// scopes every local draft, pending token, approval and request to its product.
export function FreeRewardControls({ productId }: { productId: string }) {
  return <FreeRewardEditor key={productId} productId={productId} />;
}

function FreeRewardEditor({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<FreeRewardPolicyDraft | null>(null);
  const [scopeEditing, setScopeEditing] = useState(false);
  const [selectorEdit, setSelectorEdit] = useState<FreeRewardScopeSelectors | null>(null);
  const [resolution, setResolution] = useState<FreeRewardScopeResolution | null>(null);
  const [scopeStale, setScopeStale] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState<"resolve" | "preview" | "confirm" | "read" | null>(null);
  const busyRef = useRef(false);
  const [message, setMessage] = useState("");
  const [approval, setApproval] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [needsSavedRead, setNeedsSavedRead] = useState(false);
  const read = useServerFn(getFreeProductRewardPolicy);
  const write = useServerFn(manageFreeProductRewardPolicy);
  const resolve = useServerFn(resolveFreeProductRewardScope);
  const readProducts = useServerFn(listProducts);
  const readCollections = useServerFn(listCollections);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["free-reward-policy", productId],
    queryFn: () => read({ data: { source_product_id: productId } }),
    enabled: open,
    refetchOnWindowFocus: false,
  });
  const saved = query.data;
  const policy: FreeRewardPolicyDraft =
    edit ?? (saved ? freeRewardPolicyFromRecord(saved) : initial);
  const scoped = !!policy.scope || scopeEditing;
  const selectors: FreeRewardScopeSelectors =
    selectorEdit ??
    (policy.scope
      ? {
          version: 1,
          product_ids: policy.scope.product_ids,
          collection_ids: policy.scope.collection_ids,
        }
      : emptySelectors);
  // Option lists are conveniences only. The separately admin-authorized SQL
  // resolver, never this list or a client filter, owns complete eligibility.
  const products = useQuery({
    queryKey: ["free-reward-product-options"],
    queryFn: () => readProducts(),
    enabled: open && query.isSuccess && scoped,
    refetchOnWindowFocus: false,
  });
  const collections = useQuery({
    queryKey: ["free-reward-collection-options"],
    queryFn: () => readCollections(),
    enabled: open && query.isSuccess && scoped,
    refetchOnWindowFocus: false,
  });
  const locked = !!busy || !!preview || uncertain || needsSavedRead;
  const draftCostBlocked = !validCosts(policy);
  const costReviewBlocked = !validCosts(preview?.proposed ?? policy);
  const costHelpId = `free-reward-cost-help-${productId}`;
  const productName = (id: string) =>
    resolution?.targets.find((target) => target.product_id === id)?.product_title ??
    products.data?.find((product) => product.id === id)?.title ??
    `Product ${id}`;
  const collectionName = (id: string) =>
    resolution?.collections.find((collection) => collection.id === id)?.title ??
    collections.data?.find((collection) => collection.id === id)?.title ??
    `Collection ${id}`;

  function clearApproval() {
    setPreview(null);
    setApproval("");
  }
  function change(patch: Partial<FreeRewardPolicyDraft>) {
    if (locked) return;
    setEdit({ ...policy, ...patch });
    clearApproval();
    setMessage("");
    if (scoped && patch.currency !== undefined && patch.currency !== policy.currency)
      setScopeStale(true);
  }
  function changeSelectors(next: FreeRewardScopeSelectors) {
    if (locked) return;
    setSelectorEdit(next);
    setEdit({ ...policy });
    setScopeStale(true);
    clearApproval();
    setMessage("");
  }
  function chooseMode(nextScoped: boolean) {
    if (locked || (!nextScoped && saved?.scope)) return;
    setScopeEditing(nextScoped);
    setSelectorEdit(null);
    setResolution(null);
    setScopeStale(nextScoped);
    setEdit({ ...policy, scope: undefined });
    clearApproval();
    setMessage("");
  }
  function begin(kind: NonNullable<typeof busy>) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(kind);
    setMessage("");
    return true;
  }
  function finish() {
    busyRef.current = false;
    setBusy(null);
  }

  async function resolveSelection() {
    if (locked) return;
    const parsed = freeRewardScopeResolveSchema.safeParse({
      source_product_id: productId,
      currency: policy.currency,
      scope: selectors,
    });
    if (!parsed.success) {
      setMessage(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    if (!begin("resolve")) return;
    clearApproval();
    setScopeStale(true);
    try {
      const checked = freeRewardScopeResolutionSchema.safeParse(
        await resolve({ data: parsed.data }),
      );
      if (!checked.success) throw new FreeRewardError("FREE_REWARD_SCOPE_UNAVAILABLE");
      const result = checked.data;
      const previousIdentities = new Map(
        policy.scope?.resolved_targets.map((identity) => [identity.variant_id, identity]) ?? [],
      );
      const previousCosts = new Map(
        policy.targets.map((target) => [target.variant_id, target.unit_cost_cents]),
      );
      const targets = result.scope.resolved_targets.map((identity) => ({
        variant_id: identity.variant_id,
        // A legacy variant has no historical parent proof. Do not invent one,
        // or carry a cost across a variant being reparented to another product.
        unit_cost_cents:
          previousIdentities.get(identity.variant_id)?.product_id === identity.product_id
            ? (previousCosts.get(identity.variant_id) ?? null)
            : null,
      }));
      setEdit({ ...policy, scope: result.scope, targets });
      setSelectorEdit({
        version: 1,
        product_ids: result.scope.product_ids,
        collection_ids: result.scope.collection_ids,
      });
      setResolution(result);
      setScopeStale(false);
      setMessage(
        `${result.target_count} eligible variant${result.target_count === 1 ? "" : "s"} resolved in full. Review each cost before approval.`,
      );
    } catch (error) {
      setMessage(freeRewardErrorDetails(error, "FREE_REWARD_SCOPE_UNAVAILABLE").message);
    } finally {
      finish();
    }
  }

  async function submit(confirm: boolean, savedDisable?: FreeRewardPolicy) {
    if (busyRef.current || needsSavedRead || (!confirm && uncertain)) return;
    if (confirm && (!preview || (preview.proposed.enabled && approval !== "APPROVE REWARD COSTS")))
      return;
    if (!confirm && !savedDisable && scoped && (!policy.scope || scopeStale)) {
      setMessage("Resolve the selected products and collections before previewing this policy.");
      return;
    }
    const proposed = confirm && preview ? preview.proposed : (savedDisable ?? policy);
    if (!validCosts(proposed)) {
      setMessage(unknownCostMessage);
      return;
    }
    const parsed = freeRewardPolicySchema.safeParse(proposed);
    if (!parsed.success) {
      setMessage(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    if (!begin(confirm ? "confirm" : "preview")) return;
    const wasUncertain = uncertain;
    try {
      const response = await write({
        data:
          confirm && preview
            ? {
                source_product_id: productId,
                policy: preview.proposed,
                expected_revision: preview.expected_revision,
                confirm_token: preview.confirm_token,
                ...(preview.proposed.enabled ? { approval: "APPROVE REWARD COSTS" as const } : {}),
              }
            : { source_product_id: productId, policy: parsed.data },
      });
      const checked = freeRewardPolicyResultSchema.safeParse(response);
      if (!checked.success || checked.data.state !== (confirm ? "confirmed" : "preview")) {
        throw new FreeRewardError(
          confirm ? "FREE_REWARD_CONFIRMATION_UNCERTAIN" : "FREE_REWARD_POLICY_UNAVAILABLE",
        );
      }
      const result = checked.data;
      if (result.state === "preview") {
        setPreview(result);
        setApproval("");
      } else {
        setReceipt(result);
        setUncertain(false);
        clearApproval();
        if (result.read_back === "verified") {
          qc.setQueryData(["free-reward-policy", productId], result.policy);
          setEdit(null);
          setSelectorEdit(null);
          setScopeEditing(false);
          setResolution(null);
          setScopeStale(false);
        } else {
          // A receipt proves a committed operation, not the present policy.
          setNeedsSavedRead(true);
        }
        void qc.invalidateQueries({ queryKey: ["free-reward-policy", productId] });
      }
    } catch (error) {
      const detail = freeRewardErrorDetails(
        error,
        confirm ? "FREE_REWARD_CONFIRMATION_UNCERTAIN" : "FREE_REWARD_POLICY_UNAVAILABLE",
      );
      const unresolved = confirm && (wasUncertain || detail.recovery === "reconcile");
      setUncertain(unresolved);
      setMessage(
        unresolved
          ? `${detail.message} An earlier confirmation may have committed. Keep this exact approval; do not start a new one until its audit receipt is reconciled.`
          : detail.message,
      );
      if (!unresolved && detail.recovery !== "retry") {
        clearApproval();
        if (detail.recovery === "refresh_scope") setScopeStale(true);
        if (detail.recovery === "refresh_policy") setNeedsSavedRead(true);
      }
    } finally {
      finish();
    }
  }

  async function loadSavedPolicy() {
    if (uncertain || !begin("read")) return;
    try {
      const result = await query.refetch();
      if (result.isError || result.data === undefined) throw new Error("read unavailable");
      if (receipt) {
        const same =
          result.data?.revision === receipt.policy.revision &&
          JSON.stringify(freeRewardRecordSchema.parse(result.data)) ===
            JSON.stringify(freeRewardRecordSchema.parse(receipt.policy));
        setReceipt({ ...receipt, read_back: same ? "verified" : "superseded" });
      }
      setEdit(null);
      setSelectorEdit(null);
      setScopeEditing(false);
      setResolution(null);
      setScopeStale(false);
      setNeedsSavedRead(false);
      clearApproval();
      setMessage("Loaded the current saved policy. Review any new changes before approving them.");
    } catch {
      setMessage(
        "The current saved policy is unavailable. Keep the audit receipt and retry the read.",
      );
    } finally {
      finish();
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 text-xs">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left font-semibold"
        aria-label={`Free-to-paid reward ${open ? "-" : "+"}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>Free-to-paid reward {open ? "-" : "+"}</span>
        <span className="text-[10px] font-normal text-muted-foreground">
          Account-bound · owner approved
        </span>
      </button>
      {open && (
        <>
          {query.isLoading && <p role="status">Reading reward policy...</p>}
          {query.isError && (
            <p role="alert">
              Admin access or policy unavailable.{" "}
              <button
                type="button"
                className="underline"
                disabled={!!busy}
                onClick={() => void query.refetch()}
              >
                Retry
              </button>
            </p>
          )}
          {(query.isSuccess || edit !== null || preview !== null || receipt !== null) && (
            <>
              <p className="leading-relaxed text-muted-foreground">
                One account-bound reward per customer; no stacking or retroactive grants. Costs must
                be verified by the owner. Policy changes apply to future grants only. Issued grants
                keep their original discount, expiry, eligible variants, approved costs and retained
                margin terms. Disabling stops future grants without changing issued terms.
              </p>
              <fieldset disabled={locked} className="space-y-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={policy.enabled}
                    onChange={(event) => change({ enabled: event.target.checked })}
                  />{" "}
                  Enable for future eligible free claims
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    Discount
                    <select
                      className={inputClass}
                      value={policy.percent}
                      onChange={(event) =>
                        change({ percent: Number(event.target.value) as 5 | 10 })
                      }
                    >
                      <option value={5}>5%</option>
                      <option value={10}>10%</option>
                    </select>
                  </label>
                  <label>
                    Expiry (days)
                    <input
                      className={inputClass}
                      type="number"
                      min={1}
                      max={90}
                      value={policy.expiry_days}
                      onChange={(event) => change({ expiry_days: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    Currency
                    <input
                      className={inputClass}
                      maxLength={3}
                      value={policy.currency}
                      onChange={(event) => change({ currency: event.target.value.toUpperCase() })}
                    />
                  </label>
                  <label>
                    Minimum retained margin (basis points; 1000 = 10%)
                    <input
                      className={inputClass}
                      type="number"
                      min={0}
                      max={10000}
                      value={policy.min_margin_bps}
                      onChange={(event) => change({ min_margin_bps: Number(event.target.value) })}
                    />
                  </label>
                </div>
                <label className="block">
                  Cost evidence / approved calculation reference
                  <input
                    className={inputClass}
                    maxLength={250}
                    value={policy.cost_evidence}
                    onChange={(event) => change({ cost_evidence: event.target.value })}
                  />
                </label>
                <div className="space-y-3 rounded-lg border border-border p-3">
                  <div className="space-y-1">
                    <h4 className="font-semibold">Eligible paid items</h4>
                    <p className="text-muted-foreground">
                      Eligible items are fixed when this policy is approved. Refresh and approve the
                      policy to include later collection changes. Existing rewards keep the terms
                      issued to the customer.
                    </p>
                  </div>
                  <label className="block">
                    Selection method
                    <select
                      className={inputClass}
                      value={scoped ? "scope" : "variants"}
                      onChange={(event) => chooseMode(event.target.value === "scope")}
                    >
                      <option value="variants" disabled={!!saved?.scope}>
                        Explicit variants (legacy)
                      </option>
                      <option value="scope">Products and collections</option>
                    </select>
                  </label>
                  {saved?.scope && (
                    <p className="text-muted-foreground">
                      This policy keeps its saved scope. It cannot switch back to legacy
                      variant-only selection.
                    </p>
                  )}
                  {scoped && (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <label className="block">
                            Add eligible product
                            <select
                              className={inputClass}
                              value=""
                              disabled={
                                products.isLoading ||
                                products.isError ||
                                selectors.product_ids.length >= 50
                              }
                              onChange={(event) => {
                                if (
                                  event.target.value &&
                                  !selectors.product_ids.includes(event.target.value)
                                )
                                  changeSelectors({
                                    ...selectors,
                                    product_ids: [
                                      ...selectors.product_ids,
                                      event.target.value,
                                    ].sort(),
                                  });
                              }}
                            >
                              <option value="">Choose an existing product</option>
                              {products.data
                                ?.filter((product) => product.id !== productId)
                                .map((product) => (
                                  <option
                                    key={product.id}
                                    value={product.id}
                                    disabled={selectors.product_ids.includes(product.id)}
                                  >
                                    {product.title} · {product.currency} · {product.status}
                                    {product.draft_of ? " · revision draft" : ""}
                                  </option>
                                ))}
                            </select>
                          </label>
                          {products.isLoading && <p>Loading product options...</p>}
                          {products.isError && (
                            <p role="alert">
                              Product options unavailable.{" "}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => void products.refetch()}
                              >
                                Retry product options
                              </button>
                            </p>
                          )}
                          {products.isSuccess && products.data.length === 0 && (
                            <p>No product options are available.</p>
                          )}
                          <ul className="space-y-1">
                            {selectors.product_ids.map((id) => (
                              <li
                                key={id}
                                className="flex items-start justify-between gap-2 rounded bg-muted/40 p-2"
                              >
                                <span className="min-w-0 break-words">
                                  {productName(id)}
                                  <small className="block break-all text-muted-foreground">
                                    {id}
                                  </small>
                                </span>
                                <button
                                  type="button"
                                  className="shrink-0 underline"
                                  aria-label={`Remove product ${productName(id)}`}
                                  onClick={() =>
                                    changeSelectors({
                                      ...selectors,
                                      product_ids: selectors.product_ids.filter(
                                        (value) => value !== id,
                                      ),
                                    })
                                  }
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-2">
                          <label className="block">
                            Add eligible collection
                            <select
                              className={inputClass}
                              value=""
                              disabled={
                                collections.isLoading ||
                                collections.isError ||
                                selectors.collection_ids.length >= 50
                              }
                              onChange={(event) => {
                                if (
                                  event.target.value &&
                                  !selectors.collection_ids.includes(event.target.value)
                                )
                                  changeSelectors({
                                    ...selectors,
                                    collection_ids: [
                                      ...selectors.collection_ids,
                                      event.target.value,
                                    ].sort(),
                                  });
                              }}
                            >
                              <option value="">Choose an existing collection</option>
                              {collections.data?.map((collection) => (
                                <option
                                  key={collection.id}
                                  value={collection.id}
                                  disabled={selectors.collection_ids.includes(collection.id)}
                                >
                                  {collection.title} · {collection.status}
                                  {collection.draft_of ? " · revision draft" : ""}
                                </option>
                              ))}
                            </select>
                          </label>
                          {collections.isLoading && <p>Loading collection options...</p>}
                          {collections.isError && (
                            <p role="alert">
                              Collection options unavailable.{" "}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => void collections.refetch()}
                              >
                                Retry collection options
                              </button>
                            </p>
                          )}
                          {collections.isSuccess && collections.data.length === 0 && (
                            <p>No collections are available. Select individual products instead.</p>
                          )}
                          <ul className="space-y-1">
                            {selectors.collection_ids.map((id) => (
                              <li
                                key={id}
                                className="flex items-start justify-between gap-2 rounded bg-muted/40 p-2"
                              >
                                <span className="min-w-0 break-words">
                                  {collectionName(id)}
                                  <small className="block break-all text-muted-foreground">
                                    {id}
                                  </small>
                                </span>
                                <button
                                  type="button"
                                  className="shrink-0 underline"
                                  aria-label={`Remove collection ${collectionName(id)}`}
                                  onClick={() =>
                                    changeSelectors({
                                      ...selectors,
                                      collection_ids: selectors.collection_ids.filter(
                                        (value) => value !== id,
                                      ),
                                    })
                                  }
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      <p className="text-muted-foreground">
                        The resolver checks all eligible paid variants in this currency, including
                        overlaps. Options show actual catalog status; selecting a draft does not
                        publish it. Choose up to 50 products and 50 collections, with a combined
                        result of at most 50 eligible variants.
                      </p>
                      <button
                        type="button"
                        className={actionClass}
                        disabled={
                          selectors.product_ids.length + selectors.collection_ids.length === 0
                        }
                        onClick={() => void resolveSelection()}
                      >
                        {busy === "resolve"
                          ? "Resolving eligible variants..."
                          : policy.scope
                            ? "Refresh eligible variants"
                            : "Resolve eligible variants"}
                      </button>
                      {scopeStale && (
                        <p role="status">
                          Selection or catalog needs resolution. The previous saved scope and costs
                          remain intact until a new approval.
                        </p>
                      )}
                      {policy.scope && !scopeStale && (
                        <p className="font-medium">
                          {resolution ? "Resolved" : "Saved approved scope"}:{" "}
                          {policy.scope.resolved_targets.length} of 50 eligible variants.{" "}
                          {policy.scope.resolved_targets.length === 0
                            ? "No eligible variants; this policy can only remain disabled."
                            : ""}
                        </p>
                      )}
                    </>
                  )}
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">Approved variants and costs</h4>
                  {policy.targets.map((target, index) => {
                    const identity = policy.scope?.resolved_targets.find(
                      (item) => item.variant_id === target.variant_id,
                    );
                    const detail = resolution?.targets.find(
                      (item) =>
                        item.variant_id === target.variant_id &&
                        item.product_id === identity?.product_id,
                    );
                    const label = identity
                      ? `${productName(identity.product_id)}${detail?.variant_size ? ` · ${detail.variant_size}` : ""}${detail?.variant_color ? ` · ${detail.variant_color}` : ""}`
                      : "";
                    const costValid = freeRewardUnitCostSchema.safeParse(
                      target.unit_cost_cents,
                    ).success;
                    return (
                      <div
                        role="group"
                        aria-label={`Reward target ${index + 1}`}
                        className="grid gap-2 rounded-lg border border-border p-3"
                        key={scoped ? target.variant_id : index}
                      >
                        {scoped ? (
                          <>
                            <p className="font-medium">{label || `Variant ${target.variant_id}`}</p>
                            {detail && (
                              <p className="text-muted-foreground">
                                Selling price {(detail.unit_price_cents / 100).toFixed(2)}{" "}
                                {detail.currency} · {detail.product_status}
                                {!detail.is_active || !detail.catalog_visible
                                  ? " · not currently public"
                                  : ""}
                                . Selling price is not a cost estimate.
                              </p>
                            )}
                            <details className="text-muted-foreground">
                              <summary className="cursor-pointer">Scope identity</summary>
                              <p className="break-all">Variant: {target.variant_id}</p>
                              <p className="break-all">
                                Original product: {identity?.product_id ?? "unresolved"}
                              </p>
                              <p className="break-all">
                                Original collection: {identity?.collection_id ?? "none"}
                              </p>
                            </details>
                          </>
                        ) : (
                          <label>
                            Target paid variant ID
                            <input
                              className={inputClass}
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
                        )}
                        <label>
                          {scoped
                            ? `Approved unit cost for ${label || target.variant_id} (cents)`
                            : "Approved unit cost in cents"}
                          <input
                            className={inputClass}
                            type="number"
                            min={0}
                            max={999999999}
                            step={1}
                            value={target.unit_cost_cents ?? ""}
                            aria-invalid={!costValid}
                            aria-describedby={!costValid ? costHelpId : undefined}
                            onChange={(event) => {
                              const value = event.target.value.trim();
                              change({
                                targets: policy.targets.map((item, position) =>
                                  position === index
                                    ? {
                                        ...item,
                                        unit_cost_cents: value === "" ? null : Number(value),
                                      }
                                    : item,
                                ),
                              });
                            }}
                          />
                        </label>
                        {!scoped && (
                          <button
                            type="button"
                            className="justify-self-start underline"
                            onClick={() =>
                              change({
                                targets: policy.targets.filter((_, position) => position !== index),
                              })
                            }
                          >
                            Remove target
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {!scoped && (
                    <button
                      type="button"
                      className={actionClass}
                      disabled={policy.targets.length >= 50}
                      onClick={() =>
                        change({
                          targets: [...policy.targets, { variant_id: "", unit_cost_cents: null }],
                        })
                      }
                    >
                      Add target variant
                    </button>
                  )}
                  {scoped && policy.targets.length === 0 && (
                    <p className="text-muted-foreground">
                      Resolve a selection to review its eligible variants. No cost is filled
                      automatically.
                    </p>
                  )}
                </div>
              </fieldset>
              {(draftCostBlocked || costReviewBlocked) && (
                <p
                  id={costHelpId}
                  role="alert"
                  className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3"
                >
                  {preview && draftCostBlocked && !costReviewBlocked
                    ? "Your unsaved draft has costs that still need review. This preview uses the saved approved terms; cancelling keeps your draft unchanged."
                    : unknownCostMessage}{" "}
                  Costs must be whole cents from 0 to 999999999.
                </p>
              )}
              {!preview && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      !!busy ||
                      !edit ||
                      costReviewBlocked ||
                      (scoped && (!policy.scope || scopeStale)) ||
                      uncertain ||
                      needsSavedRead
                    }
                    className={actionClass}
                    onClick={() => void submit(false)}
                  >
                    Preview policy
                  </button>
                  {saved?.enabled && (
                    <button
                      type="button"
                      className={actionClass}
                      disabled={!!busy || uncertain || needsSavedRead}
                      onClick={() =>
                        void submit(false, { ...freeRewardPolicyFromRecord(saved), enabled: false })
                      }
                    >
                      Review stopping future rewards
                    </button>
                  )}
                </div>
              )}
              {saved?.enabled && !preview && (
                <p className="text-muted-foreground">
                  Stopping future rewards uses the exact saved terms and costs, even if collections
                  changed. Unsaved edits are not included; existing customer rewards remain
                  unchanged.
                </p>
              )}
              {preview && (
                <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4">
                  <h4 className="font-semibold">Review this exact policy</h4>
                  <p role="alert" className="text-muted-foreground">
                    {preview.warning}
                  </p>
                  <p>
                    {preview.proposed.enabled
                      ? "Enabled for future grants"
                      : "Disabled for future grants"}{" "}
                    · {preview.proposed.percent}% · {preview.proposed.expiry_days} days ·{" "}
                    {preview.proposed.currency} · minimum retained margin{" "}
                    {preview.proposed.min_margin_bps} basis points.
                  </p>
                  {preview.proposed.scope ? (
                    <div className="space-y-1">
                      <p>
                        Products:{" "}
                        {preview.proposed.scope.product_ids.map(productName).join(", ") ||
                          "None individually selected"}
                      </p>
                      <p>
                        Collections:{" "}
                        {preview.proposed.scope.collection_ids.map(collectionName).join(", ") ||
                          "None selected"}
                      </p>
                      <p>
                        {preview.proposed.scope.resolved_targets.length} resolved eligible variants;
                        scope stays fixed after approval.
                      </p>
                    </div>
                  ) : (
                    <p>
                      Legacy explicit-variant policy · {preview.proposed.targets.length} target(s).
                    </p>
                  )}
                  <ul className="space-y-1">
                    {preview.proposed.targets.map((target) => (
                      <li className="break-all" key={target.variant_id}>
                        Variant {target.variant_id}: approved unit cost {target.unit_cost_cents}{" "}
                        cents.
                      </li>
                    ))}
                  </ul>
                  <p className="whitespace-pre-wrap">
                    Cost evidence: {preview.proposed.cost_evidence || "Not supplied"}
                  </p>
                  <details className="text-muted-foreground">
                    <summary className="cursor-pointer">Approval identity</summary>
                    <p className="break-all">
                      Saved revision: {preview.expected_revision ?? "New policy"}
                    </p>
                    {preview.proposed.scope && (
                      <p className="break-all">
                        Catalog revision: {preview.proposed.scope.catalog_revision}
                      </p>
                    )}
                  </details>
                  {preview.proposed.enabled && (
                    <label className="block">
                      Type APPROVE REWARD COSTS to confirm
                      <input
                        className={inputClass}
                        value={approval}
                        disabled={!!busy || uncertain}
                        onChange={(event) => setApproval(event.target.value)}
                      />
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={actionClass}
                      disabled={
                        !!busy ||
                        !validCosts(preview.proposed) ||
                        (preview.proposed.enabled && approval !== "APPROVE REWARD COSTS")
                      }
                      onClick={() => void submit(true)}
                    >
                      {busy === "confirm"
                        ? "Confirming policy..."
                        : uncertain
                          ? "Retry exact approval"
                          : "Confirm policy"}
                    </button>
                    <button
                      type="button"
                      className={actionClass}
                      disabled={!!busy || uncertain}
                      onClick={() => {
                        clearApproval();
                        setMessage("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {receipt && (
                <div role="status" className="space-y-1 rounded-lg border border-border p-3">
                  <p>
                    Audit {receipt.audit_id} ·{" "}
                    {receipt.replayed ? "original approval replayed" : "approval recorded"} ·
                    read-back {receipt.read_back}.
                  </p>
                  <p>
                    {receipt.read_back === "verified"
                      ? "The saved policy matches this receipt."
                      : receipt.read_back === "superseded"
                        ? "This approval committed, but a later policy is now saved. It has not been overwritten."
                        : "This approval committed, but the current saved policy could not be verified."}
                  </p>
                </div>
              )}
              {needsSavedRead && (
                <div className="space-y-2">
                  <p className="text-muted-foreground">
                    Loading the current saved policy replaces unsaved edits in this reward control.
                    The current draft stays here until you choose to load it.
                  </p>
                  <button
                    type="button"
                    className={actionClass}
                    disabled={!!busy}
                    onClick={() => void loadSavedPolicy()}
                  >
                    Load saved policy
                  </button>
                </div>
              )}
            </>
          )}
          {message && (
            <p role="status" className="break-words">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}

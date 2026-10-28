import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  getPreviewCart,
  getPreviewVersionPref,
  setPreviewVersionPref,
} from "@/lib/store-preview.functions";
import { getStagingState } from "@/lib/store-admin.functions";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import {
  Eye,
  ShoppingBag,
  ArrowLeft,
  GitBranch,
  Pin,
  PinOff,
  Smartphone,
  Monitor,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/preview")({ component: PreviewShell });

function PreviewShell() {
  const fetchCart = useServerFn(getPreviewCart);
  const fetchPref = useServerFn(getPreviewVersionPref);
  const fetchState = useServerFn(getStagingState);
  const setPref = useServerFn(setPreviewVersionPref);
  const qc = useQueryClient();

  const { data: cart, error: cartError, refetch: refetchCart } = useQuery({
    queryKey: ["preview-cart"],
    queryFn: () => fetchCart(),
    refetchOnWindowFocus: false,
  });
  const { data: pref, error: prefError, refetch: refetchPref } = useQuery({
    queryKey: ["preview-version-pref"],
    queryFn: () => fetchPref(),
  });
  const { data: state, error: stateError, refetch: refetchState } = useQuery({
    queryKey: ["staging-state"],
    queryFn: () => fetchState(),
  });
  const previewError = cartError ?? prefError ?? stateError;

  const pinMut = useMutation({
    mutationFn: (version_id: string | null) => setPref({ data: { version_id } }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["preview-version-pref"] });
      qc.invalidateQueries({ queryKey: ["storefront", "preview"] });
      qc.invalidateQueries({ queryKey: ["preview-cart"] });
      qc.invalidateQueries({ queryKey: ["commerce-quote", "preview"] });
      toast.success(vars ? "Preview version pinned" : "Preview reset to live");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to update pinned preview");
    },
  });

  const itemCount = (cart?.items ?? []).reduce((s: number, it: any) => s + it.quantity, 0);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const showBack = pathname !== "/admin/store/preview";
  const versions = state?.versions ?? [];
  const pinnedId = pref?.pinned?.id ?? "";
  const [frame, setFrame] = useState<"full" | "phone">("full");

  return (
    <div className="relative min-h-[calc(100dvh-7rem)] bg-[radial-gradient(60rem_40rem_at_50%_-10%,rgba(16,185,129,0.08),transparent_60%)]">
      {previewError && (
        <div className="px-4 pt-4 md:px-10">
          <StoreAdminSurfaceState
            surfaceId="store-preview"
            surfaceName="the storefront preview"
            isLoading={false}
            error={previewError}
            onRetry={() => {
              void refetchCart();
              void refetchPref();
              void refetchState();
            }}
          />
        </div>
      )}
      <div className="sticky top-[6.75rem] z-10 border-b border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-400/15 to-amber-500/10 px-4 py-2 backdrop-blur-md md:px-10">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-1 font-display font-semibold uppercase tracking-[0.18em] text-amber-100 ring-1 ring-amber-300/40">
            <Eye className="h-3 w-3" /> Sandbox
          </span>

          {/* Version selector */}
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-1 py-0.5 text-foreground">
            <GitBranch className="ml-2 h-3.5 w-3.5 text-emerald-300" />
            <select
              value={pinnedId}
              onChange={(e) => pinMut.mutate(e.target.value || null)}
              disabled={pinMut.isPending}
              className="bg-transparent py-1 pr-2 text-xs text-foreground outline-none [&>option]:bg-popover"
            >
              <option value="">Live drafts (default)</option>
              {versions.map((v: any) => (
                <option key={v.id} value={v.id}>
                  {v.label} · {new Date(v.created_at).toLocaleDateString()}
                </option>
              ))}
            </select>
            {pinnedId ? (
              <button
                onClick={() => pinMut.mutate(null)}
                title="Unpin"
                className="rounded-full p-1 text-muted-foreground hover:bg-emerald-500/10 hover:text-foreground"
              >
                <PinOff className="h-3 w-3" />
              </button>
            ) : (
              <span className="px-1 text-muted-foreground" title="No version pinned">
                <Pin className="h-3 w-3" />
              </span>
            )}
          </div>

          {pref?.pinned && (
            <span className="text-amber-100/80">
              Sandbox is reading from{" "}
              <strong className="text-muted-foreground">{pref.pinned.label}</strong> — switching does not
              redeploy live.
            </span>
          )}
          {!pref?.pinned && (
            <span className="text-amber-100/80">
              Carts, orders, and payments are simulated. No real charges.
            </span>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Preview frame size"
              className="inline-flex items-center rounded-full border border-border bg-card p-0.5 text-[11px] text-foreground"
            >
              <button
                type="button"
                onClick={() => setFrame("full")}
                aria-pressed={frame === "full"}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                  frame === "full"
                    ? "bg-emerald-500/20 text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Monitor className="h-3 w-3" /> Full
              </button>
              <button
                type="button"
                onClick={() => setFrame("phone")}
                aria-pressed={frame === "phone"}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                  frame === "phone"
                    ? "bg-emerald-500/20 text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Constrain preview to a 375px phone frame"
              >
                <Smartphone className="h-3 w-3" /> Phone
              </button>
            </div>

            <Link
              to={"/admin/store/preview/cart" as any}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
            >
              <ShoppingBag className="h-3.5 w-3.5" /> Preview cart
              {itemCount > 0 && (
                <span className="ml-1 rounded-full bg-emerald-400 px-1.5 text-[10px] font-bold text-emerald-950">
                  {itemCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </div>

      {showBack && (
        <div className="px-4 pt-4 md:px-10">
          <Link
            to={"/admin/store/preview" as any}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to storefront
          </Link>
        </div>
      )}

      {frame === "phone" ? (
        <div className="flex justify-center px-4 py-6">
          <div className="w-full max-w-[390px]">
            <div className="mb-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              <span>Phone frame · 375px preview</span>
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-amber-100/90">
                Sandbox — not the live store
              </span>
            </div>
            <PreviewScopeChecklist />
            <div className="overflow-hidden rounded-[2rem] border border-border bg-black shadow-[0_20px_60px_-20px_rgba(16,185,129,0.35)]">
              <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto">
                <Outlet />
              </div>
            </div>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">
              Switch to Full to preview desktop layout · nothing here charges a real card.
            </p>
          </div>
        </div>
      ) : (
        <div className="px-4 pt-4 md:px-10">
          <PreviewScopeChecklist />
          <Outlet />
        </div>
      )}
    </div>
  );
}

function PreviewScopeChecklist() {
  const items: Array<{ ok: boolean; label: string; note: string }> = [
    {
      ok: true,
      label: "Storefront, product & cart",
      note: "Fully browsable inside /admin/store/preview/…",
    },
    {
      ok: true,
      label: "Checkout & order confirmation",
      note: "Simulated end-to-end — no real charge, no real order.",
    },
    {
      ok: false,
      label: "Live storefront routes (/store, /product/…, /cart, /checkout)",
      note: "Not opened from here. Use the public site to visit those.",
    },
    {
      ok: false,
      label: "Payments, emails, inventory & fulfillment",
      note: "Nothing is sent, deducted or fulfilled from the sandbox.",
    },
  ];
  return (
    <details className="mb-3 rounded-xl border border-border bg-card text-[11px] text-foreground/80 open:pb-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-foreground">
        <span className="font-semibold">What's preview-only vs live?</span>
        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-muted-foreground">
          {items.filter((i) => i.ok).length} of {items.length} opened here
        </span>
      </summary>
      <ul className="space-y-1 px-3 pt-1">
        {items.map((i) => (
          <li key={i.label} className="flex items-start gap-2">
            <span
              aria-hidden
              className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                i.ok
                  ? "bg-emerald-500/20 text-muted-foreground ring-1 ring-emerald-400/30"
                  : "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30"
              }`}
            >
              {i.ok ? "✓" : "—"}
            </span>
            <span>
              <span className="text-foreground">{i.label}</span>
              <span className="text-muted-foreground"> · {i.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import {
  getStagingState,
  deployStoreLive,
  rollbackStoreVersion,
  previewRollbackVersion,
  getMyStorePerms,
  getScheduleInfo,
  publishScheduledNow,
} from "@/lib/store-admin.functions";
import { getStoreInventorySummary } from "@/lib/store-inventory-summary.functions";
import {
  ShoppingBag,
  LayoutGrid,
  Home,
  History,
  Eye,
  Undo2,
  CircleDot,
  X,
  ScrollText,
  LineChart,
  CalendarClock,
  Zap,
  Settings,
  Brain,
  Package,
  Download,
  Receipt,
  Bot,
  Activity,
  Heart,
  ClipboardList,
  FileText,
  AlertTriangle,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { toast } from "sonner";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import {
  AdminAccessDeniedNotice,
  isAdminDenied,
} from "@/components/admin/AdminAccessDeniedNotice";
import { StoreTodayStrip } from "@/components/admin/StoreTodayStrip";
import { PublicCatalogueHealthCard } from "@/components/admin/PublicCatalogueHealthCard";
import { storeStagingLabel } from "@/lib/store-staging-state";

export const Route = createFileRoute("/admin/store")({
  component: StoreShell,
  // D3-F5 / D4-F4 — a store_manager who opens a surface they may not read used
  // to land on the /admin layout's "Admin unavailable" panel, which reads as a
  // crash. The server still refuses (that is the real boundary); this only
  // decides what the refusal looks like. It lives here rather than on the
  // layout because `admin.store.*` is this lane's file and the layout is ADM's.
  errorComponent: StoreSurfaceError,
});

/**
 * A denial is a notice; anything else is still a failure. The two must not be
 * dressed up as each other — a real outage reported as "you lack the role"
 * sends an operator to ask for a grant that would not help.
 */
function StoreSurfaceError({ error: rawError, reset }: { error: unknown; reset?: () => void }) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError ?? ""));

  if (isAdminDenied(error)) {
    return (
      <div className="px-4 py-8 md:px-8">
        <AdminAccessDeniedNotice surface="this store surface" error={error} />
      </div>
    );
  }

  return (
    <div className="px-4 py-8 md:px-8">
      <div
        role="alert"
        className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-100"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-rose-200">Couldn't load this store surface</p>
          <p className="mt-1 break-words text-xs text-rose-200/80">
            {error.message || "The service is temporarily unavailable. Please try again."}
          </p>
          {reset && (
            <button
              onClick={reset}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Operating-console IA: an operator opening the shop asks, in order —
// what happened today, what are we selling, what do customers wait on,
// how do we grow, what runs itself, and is anything broken. Six sections,
// in that order. Every admin.store.* surface is reachable from exactly one
// of them; the root (TODAY) is the morning briefing, not a menu.
const TAB_GROUPS: {
  group: string;
  items: { to: string; label: string; icon: any; exact?: boolean }[];
}[] = [
  {
    group: "Today",
    items: [{ to: "/admin/store", label: "Today", icon: Home, exact: true }],
  },
  {
    group: "Catalog",
    items: [
      { to: "/admin/store/products", label: "Products", icon: ShoppingBag },
      { to: "/admin/store/collections", label: "Collections", icon: LayoutGrid },
      { to: "/admin/store/bundles", label: "Bundles", icon: Package },
      { to: "/admin/store/boosts", label: "Power-Ups", icon: Zap },
      { to: "/admin/store/import", label: "Import", icon: Download },
    ],
  },
  {
    group: "Orders",
    items: [
      { to: "/admin/orders", label: "Orders hub", icon: Receipt },
      { to: "/admin/store/audit-trail", label: "Audit trail", icon: ScrollText },
    ],
  },
  {
    group: "Growth",
    items: [
      { to: "/admin/store/offers", label: "Offers", icon: Zap },
      { to: "/admin/store/homepage", label: "Homepage", icon: Home },
      { to: "/admin/store/analytics", label: "Analytics", icon: LineChart },
      { to: "/admin/store/brain", label: "Brain", icon: Brain },
      { to: "/admin/store/wishlist", label: "Wishlist", icon: Heart },
      { to: "/admin/store/feed-diff", label: "Feed diff", icon: FileText },
    ],
  },
  {
    group: "Automate",
    items: [
      { to: "/admin/store/automation", label: "Automation", icon: Bot },
      // Spec 016 FR-016-11: Preview hidden from nav (route kept; Storefront links to it).
      { to: "/admin/store/versions", label: "Versions", icon: History },
      { to: "/admin/store/mcp-control", label: "MCP control", icon: ClipboardList },
      { to: "/admin/store/mcp-audit", label: "MCP audit", icon: ClipboardList },
    ],
  },
  {
    group: "Health",
    items: [
      { to: "/admin/store/health", label: "Health", icon: Activity },
      { to: "/admin/store/audit", label: "Audit", icon: ScrollText },
      { to: "/admin/store/pdp-check", label: "PDP check", icon: Eye },
      { to: "/admin/store/jsonld-check", label: "JSON-LD", icon: FileText },
      { to: "/admin/store/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Flattened tab list for the overview grid. */
const TABS = TAB_GROUPS.flatMap((g) => g.items);

function StoreShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isRoot = pathname === "/admin/store" || pathname === "/admin/store/";

  return (
    <div className="flex min-h-dvh flex-col">
      <StagingBar />

      <div className="border-b border-border bg-card px-4 md:px-10">
        <div className="pt-4">
          <TabGuide tab="store" />
        </div>
        <div className="flex items-stretch gap-1 overflow-x-auto pt-4">
          <Link
            to="/admin/store"
            className="mr-3 flex shrink-0 items-center gap-2 pb-3"
            activeOptions={{ exact: true }}
          >
            <ShoppingBag className="h-5 w-5 text-emerald-300" />
            <span className="font-display text-lg font-bold text-foreground">Store</span>
          </Link>
          {TAB_GROUPS.map((grp) => (
            <div
              key={grp.group}
              className="relative flex shrink-0 items-end gap-1 border-l border-border pl-2"
            >
              <span className="pointer-events-none absolute left-2 top-0 select-none text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-300/40">
                {grp.group}
              </span>
              {grp.items.map((t) => (
                <Link
                  key={t.to}
                  to={t.to as any}
                  activeOptions={t.exact ? { exact: true } : undefined}
                  className="group relative flex shrink-0 items-center gap-2 px-3 pb-3 pt-1 text-sm text-foreground/50 transition hover:text-foreground"
                  activeProps={{
                    className:
                      "text-foreground after:absolute after:bottom-0 after:left-2 after:right-2 after:h-[2px] after:rounded-full after:bg-emerald-400 after:shadow-[0_0_12px_rgba(52,211,153,0.7)]",
                  }}
                >
                  <t.icon className="h-4 w-4" />
                  {t.label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1">
        {isRoot ? (
          <StoreOverview />
        ) : (
          <>
            <SubTabGuidance pathname={pathname} />
            <Outlet />
          </>
        )}
      </div>
    </div>
  );
}

const SUB_TAB_NOTE: Record<string, string> = {
  "/admin/store/products":
    "Saving an ACTIVE product updates the live store straight away (shoppers see it within a minute). New or inactive products stay hidden until you tick Active and publish — they need a public title, image and price. Only the FAQ/pillars wait for \"Save & publish content\".",
  "/admin/store/collections":
    "Collection changes remain private until a catalog version is published. Shoppers still see the last published version.",
  "/admin/store/homepage":
    "Homepage edits stay private as drafts. Use Preview, then publish a catalog version from Versions.",
  "/admin/store/preview":
    "Preview shows unpublished drafts before the next catalog version. Preview carts and orders stay sandboxed.",
  "/admin/store/offers":
    "Offers apply at checkout on the live store immediately. Test each code in Preview before sharing — no drafts here.",
  "/admin/store/analytics":
    "Analytics reflect the live store only — drafts don't generate traffic. Wide tables scroll sideways on mobile.",
  "/admin/store/brain":
    "Plain-language weekly read of your store data. Suggestions here are DRAFT experiments only — nothing auto-publishes.",
  "/admin/store/versions":
    "Each deploy creates an immutable snapshot here. Rollback restores the full catalog snapshot from that version to the live store — products, variants, images, collections, and homepage sections.",
  "/admin/store/audit":
    "Read-only trail of every store change — products, prices, deploys, rollbacks, order transitions.",
  "/admin/store/boosts":
    "Power-Ups activate only on paid, digital, no-shipping orders. No fake boosts — if an order isn't eligible, it won't appear here.",
  "/admin/store/wishlist":
    "Real signals only: back-in-stock, price-drop, and low-stock alerts fire from actual product state. Nothing here is simulated.",
  "/admin/store/settings":
    "Settings apply immediately to the live store — they are NOT part of the draft/deploy pipeline. Double-check before saving.",
  "/admin/store/import":
    "One supplier link becomes an ADMIN DRAFT — never a published product. Review the flagged fields, save the draft, then finish and publish it in Products. Imports never charge, never publish, never touch feeds.",
  "/admin/store/health":
    "One read of the whole shop: guest visibility, sandbox rail, webhooks, ledger, inventory, feeds, messaging, automation. Unknown is not healthy — a check that cannot run says so.",
  "/admin/store/automation":
    "Every post-commit job with a visible state: queued, running, succeeded, failed, retrying. A failed job never un-writes its order or product — it waits here for a human.",
  "/admin/store/bundles":
    "Bundles group products into one buyable offer. Stock still comes from the underlying variants — a bundle never invents availability.",
  "/admin/store/feed-diff":
    "What the shopping feeds would send versus what the catalog holds. A drift here is a product truth problem, not a feed problem.",
  "/admin/store/mcp-control":
    "Machine-operator controls for the store catalog. Every mutation is staff-gated and audited like a human click.",
  "/admin/store/mcp-audit":
    "Read-only trail of machine-operator actions on the catalog — what ran, as whom, and what changed.",
  "/admin/store/audit-trail":
    "Every store change with actor and timestamp. If it is not here, it did not happen.",
  "/admin/store/pdp-check":
    "Product pages as a stranger sees them: price, images, variants, structured data. A failing check here is a lost sale.",
  "/admin/store/jsonld-check":
    "Structured data the crawlers read. Valid markup here is what makes products eligible for rich results.",
};

function SubTabGuidance({ pathname }: { pathname: string }) {
  const key = Object.keys(SUB_TAB_NOTE).find((k) => pathname.startsWith(k));
  if (!key) return null;
  return (
    <div className="mx-4 mt-4 rounded-xl border border-border bg-emerald-500/5 px-4 py-2 text-[11px] text-foreground/80 md:mx-10">
      {SUB_TAB_NOTE[key]}
    </div>
  );
}

function StagingBar() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isCatalogReleaseScreen = pathname === "/admin/store/versions";
  const fetchState = useServerFn(getStagingState);
  const fetchPerms = useServerFn(getMyStorePerms);
  const fetchSchedule = useServerFn(getScheduleInfo);
  const deploy = useServerFn(deployStoreLive);
  const rollback = useServerFn(rollbackStoreVersion);
  const previewRollback = useServerFn(previewRollbackVersion);
  const publishNow = useServerFn(publishScheduledNow);
  const qc = useQueryClient();

  const stagingQ = useQuery({ queryKey: ["staging-state"], queryFn: () => fetchState() });
  const { data } = stagingQ;
  const { data: permsData } = useQuery({ queryKey: ["store-perms"], queryFn: () => fetchPerms() });
  const { data: schedule } = useQuery({
    queryKey: ["store-schedule"],
    queryFn: () => fetchSchedule(),
    refetchInterval: 60000,
  });
  const perms = permsData?.perms ?? { view: true, edit: false, deploy: false, rollback: false };

  useEffect(() => {
    const channel = supabase
      .channel("admin-store-deployment")
      .on("postgres_changes", { event: "*", schema: "public", table: "store_deployment" }, () => {
        qc.invalidateQueries({ queryKey: ["staging-state"] });
        qc.invalidateQueries({ queryKey: ["store-audit-log"] });
        qc.invalidateQueries({ queryKey: ["admin-products"] });
        qc.invalidateQueries({ queryKey: ["store-schedule"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "store_versions" }, () =>
        qc.invalidateQueries({ queryKey: ["staging-state"] }),
      );
    safeSubscribe(channel);
    return () => {
      safeRemoveChannel(channel);
    };
  }, [qc]);

  const [showDeploy, setShowDeploy] = useState(false);
  const [label, setLabel] = useState("");
  const [notes, setNotes] = useState("");

  const deployMut = useMutation({
    mutationFn: (v: { label: string; notes: string }) => deploy({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      setShowDeploy(false);
      setLabel("");
      setNotes("");
      toast.success("Version created from the approved public catalog");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Deploy failed");
    },
  });

  const rollbackMut = useMutation({
    mutationFn: (id: string) => rollback({ data: { version_id: id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      setRollbackTarget(null);
      toast.success("Version rolled back successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Rollback failed");
    },
  });

  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const { data: rollbackPreview, isFetching: rbLoading } = useQuery({
    queryKey: ["rollback-preview", rollbackTarget],
    queryFn: () => previewRollback({ data: { version_id: rollbackTarget! } }),
    enabled: !!rollbackTarget,
  });

  const publishNowMut = useMutation({
    mutationFn: () => publishNow({}),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["store-schedule"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      if (result.blocked.length > 0) {
        toast.warning(`${result.published_products} products published; ${result.blocked.length} blocked by readiness or errors`);
      } else {
        toast.success(`Due releases processed (${result.published_products} products published)`);
      }
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Publishing scheduled release failed");
    },
  });

  const active = data?.deployment?.active_version;
  // Fail closed when the current server did not provide classified counts.
  const draftCount = data?.counts?.merchantDraft ?? 0;
  const qaDraftCount = data?.counts?.qaDraft ?? 0;
  // Private QA fixtures are not launch-ready merchandise. They should not
  // trigger the merchant release banner or its bulk-publish action.
  const hasDrafts = draftCount > 0;
  // A catalog version contains only products already published through the
  // product readiness authority; QA fixtures and unapproved drafts stay private.
  const canSnapshot = stagingQ.isSuccess && (data?.counts?.publicProductCount ?? 0) > 0;
  const previousVersion = (data?.versions ?? []).find((v: any) => v.id !== active?.id);
  const next = schedule?.next;
  const dueCount = schedule?.due ?? 0;
  const stagingLabel = storeStagingLabel({
    activeLabel: active?.label ?? null,
    publicProductCount: data?.counts?.publicProductCount ?? 0,
  });

  return (
    <>
      <div className="sticky top-14 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-gradient-to-r from-emerald-950/60 via-black/60 to-emerald-950/60 px-4 py-2.5 backdrop-blur-xl md:px-10">
        <div className="flex items-center gap-2">
          <CircleDot
            className={`h-3.5 w-3.5 ${hasDrafts ? "text-amber-400 animate-pulse" : "text-emerald-400"}`}
          />
          <span className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
            {hasDrafts ? `${draftCount} catalog draft${draftCount === 1 ? "" : "s"} awaiting review` : "Catalog in sync"}
          </span>
        </div>

        <div className="hidden items-center gap-3 text-[11px] text-muted-foreground sm:flex">
          {stagingQ.isLoading ? (
            <span>Loading store state…</span>
          ) : stagingQ.isError ? (
            <button
              type="button"
              onClick={() => void stagingQ.refetch()}
              className="min-h-11 text-left text-rose-200"
            >
              Store state unavailable · Try again
            </button>
          ) : (
            <>
              <span>
                {stagingLabel}
                {active ? ` · ${new Date(active.created_at).toLocaleDateString()}` : ""}
              </span>
              {draftCount > 0 && <span>· {draftCount} merchant draft product(s)</span>}
              {qaDraftCount > 0 && <span>· {qaDraftCount} private QA draft(s), not live</span>}
            </>
          )}
        </div>

        {next && (
          <div
            className="hidden items-center gap-1.5 rounded-full border border-teal-900/40 bg-teal-500/10 px-2.5 py-1 text-[11px] text-teal-200 md:inline-flex"
            title={`Next auto-publish: ${new Date(next.publish_at).toLocaleString()}`}
          >
            <CalendarClock className="h-3 w-3" />
            <span>
              {dueCount > 0 ? `${dueCount} due now · ` : "Next auto-publish "}
              {new Date(next.publish_at).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {/* Spec 016 FR-016-11: "View store" opens the REAL storefront in a new
              tab — what shoppers see now — instead of the staging preview. */}
          <a
            href="/store"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-emerald-500/10"
          >
            <Eye className="h-3.5 w-3.5" /> View store
          </a>
          {perms.deploy && dueCount > 0 && (
            <button
              onClick={() => {
                const count = dueCount;
                if (
                  window.confirm(
                    `Process ${count} due scheduled release${count === 1 ? "" : "s"} now? Readiness checks apply to products; QA fixtures stay private.`,
                  )
                ) {
                  publishNowMut.mutate();
                }
              }}
              disabled={publishNowMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-900/40 bg-teal-500/10 px-3 py-1.5 text-xs text-teal-100 hover:bg-teal-500/20 disabled:opacity-50"
              title="Run due products through readiness checks and publish due collections/sections"
            >
              <Zap className="h-3.5 w-3.5" />
              {publishNowMut.isPending ? "Processing…" : "Process due releases"}
            </button>
          )}
          {perms.rollback && previousVersion && (
            <button
              onClick={() => setRollbackTarget(previousVersion.id)}
              disabled={rollbackMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-900/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
            >
              <Undo2 className="h-3.5 w-3.5" /> Rollback
            </button>
          )}
          {perms.deploy && canSnapshot && (isCatalogReleaseScreen ? (
            <button
              type="button"
              onClick={() => setShowDeploy(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              <Package className="h-3.5 w-3.5" /> Create catalog version
            </button>
          ) : (
            <Link
              to="/admin/store/versions"
              className="inline-flex min-h-11 items-center rounded-full border border-border px-3 py-2 text-xs text-foreground hover:bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              Review published catalog
            </Link>
          ))}
          {perms.deploy && !canSnapshot && hasDrafts && (
            <span role="status" className="text-xs text-amber-200">
              Publish a ready product first; drafts remain private
            </span>
          )}
          {qaDraftCount > 0 && canSnapshot && (
            <span role="status" className="text-xs text-muted-foreground">
              {qaDraftCount} QA draft(s) excluded
            </span>
          )}
          {!perms.deploy && (
            <span className="rounded-full border border-border px-3 py-1.5 text-[11px] text-muted-foreground">
              Read-only
            </span>
          )}
        </div>
      </div>

      {showDeploy && canSnapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4" role="dialog" aria-modal="true" aria-labelledby="catalog-release-heading">
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-6">
            <button
              onClick={() => setShowDeploy(false)}
              className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 id="catalog-release-heading" className="font-display text-xl font-bold text-foreground">Create catalog version</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              This creates a version of products already approved and visible in the public catalog,
              plus staged collections and homepage sections. Product drafts stay private until
              published through the product readiness workflow. QA fixtures are excluded.
            </p>
            <label className="mt-4 block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Version label
              </span>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Spring Drop v1"
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-500/50"
              />
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Release notes (optional)
              </span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-500/50"
              />
            </label>
            {deployMut.error && (
              <p className="mt-2 text-xs text-rose-400">{(deployMut.error as any).message}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowDeploy(false)}
                className="rounded-full px-4 py-2 text-sm text-muted-foreground"
              >
                Cancel
              </button>
              <button
                onClick={() => deployMut.mutate({ label, notes })}
                disabled={!label || deployMut.isPending || !canSnapshot}
                className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {deployMut.isPending ? "Creating..." : "Create catalog version"}
              </button>
            </div>
          </div>
        </div>
      )}

      {rollbackTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4">
          <div className="relative w-full max-w-md rounded-3xl border border-amber-900/50 bg-card p-6">
            <button
              onClick={() => setRollbackTarget(null)}
              className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-amber-100">Preview rollback</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              This will restore the full catalog snapshot from{" "}
              <span className="text-foreground">{rollbackPreview?.version?.label ?? "…"}</span> to
              the live store. Records not in the snapshot will be archived.
            </p>

            {rbLoading && <p className="mt-4 text-xs text-muted-foreground">Loading snapshot…</p>}

            {rollbackPreview && (
              <div className="mt-4 space-y-3">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <div className="mb-2 text-[11px] uppercase tracking-widest text-muted-foreground">
                    Will be restored from snapshot
                  </div>
                  <ul className="grid grid-cols-2 gap-2 text-xs text-foreground">
                    <li>
                      Products{" "}
                      <span className="float-right font-mono text-emerald-300">
                        {rollbackPreview.restore.products}
                      </span>
                    </li>
                    <li>
                      Variants{" "}
                      <span className="float-right font-mono text-emerald-300">
                        {rollbackPreview.restore.variants}
                      </span>
                    </li>
                    <li>
                      Images{" "}
                      <span className="float-right font-mono text-emerald-300">
                        {rollbackPreview.restore.images}
                      </span>
                    </li>
                    <li>
                      Collections{" "}
                      <span className="float-right font-mono text-emerald-300">
                        {rollbackPreview.restore.collections}
                      </span>
                    </li>
                    <li className="col-span-2">
                      Homepage sections{" "}
                      <span className="float-right font-mono text-emerald-300">
                        {rollbackPreview.restore.homepage_sections}
                      </span>
                    </li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-amber-900/40 bg-amber-500/5 p-4 text-xs text-amber-100/80">
                  Currently live: {rollbackPreview.live.products} products ·{" "}
                  {rollbackPreview.live.collections} collections ·{" "}
                  {rollbackPreview.live.homepage_sections} homepage sections. Any live record
                  missing from the snapshot will be archived.
                </div>
              </div>
            )}

            {(() => {
              const r = rollbackPreview?.restore;
              const totalRestore = r
                ? r.products + r.variants + r.images + r.collections + r.homepage_sections
                : 0;
              const empty = !!rollbackPreview && totalRestore === 0;
              const noProducts =
                !!rollbackPreview && r!.products === 0 && (rollbackPreview.live.products ?? 0) > 0;
              const invalid = empty || noProducts;
              return (
                <>
                  {invalid && (
                    <p className="mt-3 text-xs text-rose-300">
                      {empty
                        ? "Snapshot is empty — rollback is disabled to prevent wiping the live catalog."
                        : "Snapshot has no products but live has active products — rollback would archive them all. Disabled."}
                    </p>
                  )}
                  {rollbackMut.error && (
                    <p className="mt-2 text-xs text-rose-400">
                      {(rollbackMut.error as any).message}
                    </p>
                  )}
                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      onClick={() => setRollbackTarget(null)}
                      className="rounded-full px-4 py-2 text-sm text-muted-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => rollbackMut.mutate(rollbackTarget)}
                      disabled={rollbackMut.isPending || rbLoading || !rollbackPreview || invalid}
                      className="rounded-full bg-amber-500 px-5 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      {rollbackMut.isPending
                        ? "Restoring…"
                        : `Confirm rollback (${totalRestore} items)`}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}

const INVENTORY_CARDS: {
  key: keyof import("@/lib/store-inventory-summary.functions").InventorySummary;
  label: string;
  tone: string;
}[] = [
  { key: "totalProducts", label: "Total Products", tone: "text-foreground" },
  { key: "activeProducts", label: "Active Drops", tone: "text-foreground" },
  { key: "physicalStock", label: "Physical Stock", tone: "text-foreground" },
  { key: "reservedHeld", label: "Reserved (held)", tone: "text-amber-200" },
  { key: "netAvailable", label: "On Hand Less Holds", tone: "text-muted-foreground" },
  { key: "liveAvailable", label: "Sellable Now", tone: "text-emerald-200" },
  { key: "lowStockProducts", label: "Low-Stock Alerts", tone: "text-red-300" },
];

function InventoryMatrix() {
  const fetchSummary = useServerFn(getStoreInventorySummary);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin", "store", "inventory-summary"],
    queryFn: () => fetchSummary(),
    staleTime: 30_000,
  });

  return (
    <div className="px-6 pt-6 md:px-10">
      <StoreAdminSurfaceState
        surfaceId="admin-store-inventory"
        surfaceName="Inventory summary"
        isLoading={isLoading}
        error={error}
        isEmpty={!data}
        emptyTitle="No inventory data available"
        emptyMessage="Inventory snapshot could not be computed."
        onRetry={() => refetch()}
        skeleton={
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {INVENTORY_CARDS.map((c) => (
              <div
                key={c.key}
                className="min-h-[72px] animate-pulse rounded-2xl border border-border bg-card/60 p-4"
              >
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {c.label}
                </div>
                <div className="mt-2 h-7 w-12 rounded bg-muted-foreground/20" />
              </div>
            ))}
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {INVENTORY_CARDS.map((c) => (
            <div
              key={c.key}
              className="min-h-[72px] rounded-2xl border border-border bg-gradient-to-br from-black/60 to-emerald-950/30 p-4"
            >
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300/50">
                {c.label}
              </div>
              <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${c.tone}`}>
                {!data ? "—" : (data[c.key] as number).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </StoreAdminSurfaceState>
    </div>
  );
}

function StoreOverview() {
  return (
    <>
      {/*
        Money and work owed come before stock counts and before the tile menu.
        An operator opening the shop asks "did anything happen, and is anything
        waiting on me" — this page used to answer neither.
      */}
      <StoreTodayStrip />
      {/*
        Directly under the money, because it is the question the money depends
        on. A shop with no visible products cannot take any.
      */}
      <PublicCatalogueHealthCard />
      <InventoryMatrix />
      <div className="grid gap-4 p-6 md:grid-cols-2 md:p-10">
        {TABS.map((t) => (
          <Link
            key={t.to}
            to={t.to as any}
            className="group relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-black/60 to-emerald-950/30 p-6 transition hover:border-emerald-400/40 hover:shadow-[0_0_40px_rgba(52,211,153,0.15)]"
          >
            <t.icon className="h-7 w-7 text-emerald-300" />
            <h3 className="mt-4 font-display text-xl font-bold text-foreground">{t.label}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Open the {t.label.toLowerCase()} workspace
            </p>
          </Link>
        ))}
      </div>
    </>
  );
}

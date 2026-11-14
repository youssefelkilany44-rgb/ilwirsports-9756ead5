import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { resolveMembershipTiers } from "@/lib/membership-tiers";
import {
  listAdminUsers,
  getAdminUserDetail,
  getAdminUserExtras,
  setUserSuspension,
  revokeAdminRole,
  grantAdminByEmail,
} from "@/lib/admin-users.functions";
import {
  getAccountClassificationCounts,
  getProfileIntegrityReport,
  getAccountClassificationsForUsers,
  classifyAccount,
} from "@/lib/admin-player-command.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  Search,
  Shield,
  ShieldOff,
  List as ListIcon,
  Globe as GlobeIcon,
  BarChart3,
  Radio,
  AlertTriangle,
  MessageSquare,
  BugPlay,
  UserCog,
  X,
} from "lucide-react";
import { UsersGlobe } from "@/components/admin/UsersGlobe";
import { UsersAnalytics } from "@/components/admin/UsersAnalytics";
import { LivePlayerPulse } from "@/components/admin/LivePlayerPulse";
import { GrowthAtlas } from "@/components/admin/GrowthAtlas";
import {
  PccActivityTab,
  PccJourneyTab,
  PccSessionsTab,
  PccPaymentsTab,
  PccSupportTab,
} from "@/components/admin/PlayerCommandSheetTabs";
import { PccLifecycleTab } from "@/components/admin/PccLifecycleTab";
import { PccErrorsTab } from "@/components/admin/PccErrorsTab";
import { Activity, CalendarDays, CreditCard, Heart } from "lucide-react";

import {
  PCC_TAB_VALUES,
  PCC_SHEET_VALUES,
  isValidPccTab,
  isValidPccSheet,
  isValidUuid,
  type PccTab,
  type PccSheet,
} from "@/lib/admin-operations-registry";

const KIND_VALUES = ["", "real", "internal", "test", "needs_classification"] as const;
type KindFilter = (typeof KIND_VALUES)[number];

// Q param bounds — keep URLs readable and safe.
const Q_MAX = 80;
const CITY_MAX = 60;
// ISO-date (YYYY-MM-DD) — validated cheaply without a Date parse round-trip.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "Player Command Center · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => {
    const rawTab = typeof s.tab === "string" ? s.tab : "";
    const tab: PccTab = isValidPccTab(rawTab) ? rawTab : "directory";
    const rawUserId = typeof s.userId === "string" ? s.userId : "";
    const userId = isValidUuid(rawUserId) ? rawUserId : undefined;
    // Sheet is meaningless without a valid userId — sanitized out.
    const rawSheet = typeof s.sheet === "string" ? s.sheet : "";
    const sheet: PccSheet | undefined = userId && isValidPccSheet(rawSheet) ? rawSheet : undefined;
    const cityParam =
      typeof s.city === "string" && s.city.length <= CITY_MAX
        ? s.city.trim() || undefined
        : undefined;
    const qParam =
      typeof s.q === "string" && s.q.length <= Q_MAX ? s.q.trim() || undefined : undefined;
    const signupSince =
      typeof s.signupSince === "string" && DATE_RE.test(s.signupSince) ? s.signupSince : undefined;
    const suspendedOnly = s.suspendedOnly === true || s.suspendedOnly === "true" || undefined;
    const includeInternalTest =
      s.includeInternalTest === true || s.includeInternalTest === "true" || undefined;
    const rawKind = typeof s.kind === "string" ? s.kind : "";
    const kind: Exclude<KindFilter, ""> | undefined =
      (KIND_VALUES as readonly string[]).includes(rawKind) && rawKind !== ""
        ? (rawKind as Exclude<KindFilter, "">)
        : undefined;
    const pageNum =
      typeof s.page === "number"
        ? s.page
        : typeof s.page === "string"
          ? Number.parseInt(s.page, 10)
          : NaN;
    const page = Number.isFinite(pageNum) && pageNum >= 0 && pageNum < 10000 ? pageNum : undefined;

    return {
      tab,
      userId,
      sheet,
      city: cityParam,
      q: qParam,
      signupSince,
      suspendedOnly,
      includeInternalTest,
      kind,
      page,
    } as {
      tab: PccTab;
      userId: string | undefined;
      sheet: PccSheet | undefined;
      city: string | undefined;
      q: string | undefined;
      signupSince: string | undefined;
      suspendedOnly: true | undefined;
      includeInternalTest: true | undefined;
      kind: Exclude<KindFilter, ""> | undefined;
      page: number | undefined;
    };
  },
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.users.beforeLoad", location.pathname);
  },
  component: PlayerCommandCenterPage,
});

const PAGE_SIZE = 25;

function PlayerCommandCenterPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();

  // Local mirrors ONLY for the typing UX of text inputs. Committed to URL
  // state on submit/blur/change so refresh + back/forward restore the view.
  const [searchInput, setSearchInput] = useState(search.q ?? "");
  React.useEffect(() => {
    setSearchInput(search.q ?? "");
  }, [search.q]);

  const city = search.city ?? "";
  const signupSince = search.signupSince ?? "";
  const suspendedOnly = !!search.suspendedOnly;
  const includeInternalTest = !!search.includeInternalTest;
  const kindFilter = search.kind ?? "";
  const page = search.page ?? 0;
  const searchApplied = search.q ?? "";

  const patchSearch = React.useCallback(
    (patch: Record<string, unknown>) => {
      navigate({ search: (prev: any) => ({ ...prev, ...patch }), replace: true });
    },
    [navigate],
  );

  const setCity = (v: string) =>
    patchSearch({ city: v.trim() ? v.trim().slice(0, 60) : undefined, page: undefined });
  // Local mirror so the City input doesn't fire a server query per keystroke —
  // committed to URL state on blur/Enter like the search box.
  const [cityInput, setCityInput] = useState(city);
  React.useEffect(() => {
    setCityInput(city);
  }, [city]);
  const commitCity = () => {
    if (cityInput.trim() === city.trim()) return;
    setCity(cityInput);
  };
  const setSignupSince = (v: string) =>
    patchSearch({
      signupSince: v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined,
      page: undefined,
    });
  const setSuspendedOnly = (v: boolean) =>
    patchSearch({ suspendedOnly: v ? true : undefined, page: undefined });
  const setIncludeInternalTest = (v: boolean) =>
    patchSearch({ includeInternalTest: v ? true : undefined });
  const setKindFilter = (v: string) => patchSearch({ kind: v || undefined, page: undefined });
  const setPage = (updater: number | ((p: number) => number)) => {
    const next = typeof updater === "function" ? updater(page) : updater;
    patchSearch({ page: next > 0 ? next : undefined });
  };
  const commitSearchInput = () => {
    const trimmed = searchInput.trim().slice(0, 80);
    patchSearch({ q: trimmed || undefined, page: undefined });
  };

  const openUserId = search.userId ?? null;
  const setOpenUserId = (id: string | null) => {
    // Closing the sheet clears BOTH userId AND sheet (sheet-without-userId
    // is invalid state and MUST NOT persist in the URL).
    patchSearch({ userId: id ?? undefined, sheet: id ? search.sheet : undefined });
  };
  const setTab = (tab: PccTab) => patchSearch({ tab });
  const sheetTab: PccSheet = search.sheet ?? "overview";
  const setSheetTab = (t: PccSheet) => patchSearch({ sheet: t });

  const listFn = useServerFn(listAdminUsers);
  const detailFn = useServerFn(getAdminUserDetail);
  const extrasFn = useServerFn(getAdminUserExtras);
  const suspendFn = useServerFn(setUserSuspension);
  const revokeFn = useServerFn(revokeAdminRole);
  const grantFn = useServerFn(grantAdminByEmail);
  const classificationsFn = useServerFn(getAccountClassificationsForUsers);
  const classCountsFn = useServerFn(getAccountClassificationCounts);
  const classifyFn = useServerFn(classifyAccount);
  const integrityFn = useServerFn(getProfileIntegrityReport);
  const integrityQ = useQuery({
    queryKey: ["admin-profile-integrity"],
    queryFn: () => integrityFn(),
    staleTime: 60_000,
  });
  const [integrityOpen, setIntegrityOpen] = React.useState(false);

  const [membershipFilter, setMembershipFilter] = React.useState<"" | "free" | "paid">("");
  const queryKey = ["admin-users", searchApplied, city, signupSince, suspendedOnly, membershipFilter, page];
  const listQ = useQuery({
    queryKey,
    queryFn: () =>
      listFn({
        data: {
          search: searchApplied || undefined,
          city: city || undefined,
          signupSince: signupSince ? new Date(signupSince).toISOString() : undefined,
          suspended: suspendedOnly || undefined,
          membership: membershipFilter || undefined,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
      }),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-users"] });
    qc.invalidateQueries({ queryKey: ["admin-user-detail"] });
    qc.invalidateQueries({ queryKey: ["admin-user-extras"] });
  };

  const suspendMut = useMutation({
    mutationFn: (vars: { userId: string; action: "suspend" | "lift"; reason?: string }) =>
      suspendFn({ data: vars }),
    onSuccess: () => {
      toast.success("Suspension updated");
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const revokeMut = useMutation({
    mutationFn: (vars: { user_id: string; role: any }) => revokeFn({ data: vars }),
    onSuccess: () => {
      toast.success("Role revoked");
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const grantMut = useMutation({
    mutationFn: (vars: { email: string; role: any }) => grantFn({ data: vars }),
    onSuccess: (res: any) => {
      if (res?.ok) {
        toast.success("Role granted");
        invalidateAll();
      } else {
        toast.message("No account found for that email");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const rows: any[] = listQ.data?.rows ?? [];
  const total: number = listQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const rowIds = useMemo(() => rows.map((r: any) => r.id).filter(Boolean), [rows]);
  const classQ = useQuery({
    queryKey: ["admin-users-classifications", rowIds],
    queryFn: () => classificationsFn({ data: { userIds: rowIds } }),
    enabled: rowIds.length > 0,
  });
  const kindByUser: Record<string, string> = classQ.data?.byUser ?? {};

  const tiersQ = useQuery({
    queryKey: ["admin-users-tiers", rowIds],
    queryFn: () => resolveMembershipTiers(rowIds),
    enabled: rowIds.length > 0,
  });
  const tierByUser = tiersQ.data ?? {};

  const countsQ = useQuery({
    queryKey: ["admin-classification-counts"],
    queryFn: () => classCountsFn(),
  });

  const classifyMut = useMutation({
    mutationFn: (vars: { userId: string; kind: any; reason?: string | null }) =>
      classifyFn({ data: vars }),
    onSuccess: () => {
      toast.success("Classification updated");
      qc.invalidateQueries({ queryKey: ["admin-users-classifications"] });
      qc.invalidateQueries({ queryKey: ["admin-classification-counts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to classify"),
  });

  const visibleRows = useMemo(() => {
    let out = rows;
    if (!includeInternalTest) {
      out = out.filter((r: any) => (kindByUser[r.id] ?? "real") === "real");
    }
    if (kindFilter) {
      out = out.filter((r: any) => (kindByUser[r.id] ?? "real") === kindFilter);
    }
    return out;
  }, [rows, kindByUser, includeInternalTest, kindFilter]);

  const kindBadge = (k: string) => {
    const map: Record<string, string> = {
      real: "bg-emerald-900/40 text-muted-foreground",
      internal: "bg-sky-900/40 text-foreground",
      test: "bg-amber-900/40 text-amber-200",
      needs_classification: "bg-fuchsia-900/40 text-fuchsia-200",
    };
    const label: Record<string, string> = {
      real: "Real",
      internal: "Internal",
      test: "Test",
      needs_classification: "Needs classification",
    };
    return (
      <span
        className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${map[k] ?? "bg-card text-emerald-300/60"}`}
      >
        {label[k] ?? "Unclassified"}
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-foreground">Player Command Center</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Know every player, support them in context, protect the community, and grow ILWIR with
          real data.
        </p>
      </div>

      <AdminSurfaceGuide routePattern="/admin/users" />
      <AdminSurfaceGuide
        entryId={
          search.tab === "live"
            ? "live-player-pulse"
            : search.tab === "atlas"
              ? "growth-atlas"
              : search.tab === "insights"
                ? "users-insights"
                : "users-directory"
        }
      />

      <Tabs value={search.tab} onValueChange={(v) => setTab(v as PccTab)} className="space-y-4">
        <TabsList aria-label="Player Command Center sections" className="flex h-auto min-h-11 w-full max-w-full justify-start gap-1 overflow-x-auto border border-border bg-card p-1">
          <TabsTrigger
            value="directory"
            className="min-h-11 shrink-0 data-[state=active]:bg-primary/20 data-[state=active]:text-foreground"
          >
            <ListIcon className="mr-1.5 h-3.5 w-3.5" /> Directory
          </TabsTrigger>
          <TabsTrigger
            value="live"
            className="min-h-11 shrink-0 data-[state=active]:bg-primary/20 data-[state=active]:text-foreground"
          >
            <Radio className="mr-1.5 h-3.5 w-3.5" /> Live
          </TabsTrigger>
          <TabsTrigger
            value="atlas"
            className="min-h-11 shrink-0 data-[state=active]:bg-primary/20 data-[state=active]:text-foreground"
          >
            <GlobeIcon className="mr-1.5 h-3.5 w-3.5" /> Growth Atlas
          </TabsTrigger>
          <TabsTrigger
            value="insights"
            className="min-h-11 shrink-0 data-[state=active]:bg-primary/20 data-[state=active]:text-foreground"
          >
            <BarChart3 className="mr-1.5 h-3.5 w-3.5" /> Insights
          </TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-4">
          <div className="flex min-w-0 flex-wrap items-end gap-2 rounded-lg border border-border bg-emerald-950/30 p-3">
            <form
              className="flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto"
              onSubmit={(e) => {
                e.preventDefault();
                commitSearchInput();
              }}
            >
              <label className="flex min-w-0 flex-1 flex-col text-xs text-muted-foreground sm:flex-initial">
                Search
                <div className="relative min-w-0">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="name or @username"
                    className="h-11 w-full min-w-0 pl-8 sm:w-64"
                    data-testid="admin-users-search"
                  />
                </div>
              </label>
              <Button type="submit" className="h-11 shrink-0">
                Apply
              </Button>
            </form>
            <label className="flex flex-col text-xs text-muted-foreground">
              City
              <Input
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                onBlur={commitCity}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitCity();
                  }
                }}
                placeholder="e.g. Kuala Lumpur"
                className="h-9 w-48"
              />
            </label>
            <label className="flex flex-col text-xs text-muted-foreground">
              Signed up since
              <Input
                type="date"
                value={signupSince}
                onChange={(e) => {
                  setSignupSince(e.target.value);
                  setPage(0);
                }}
                className="h-9 w-44"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground/80">
              <input
                type="checkbox"
                checked={suspendedOnly}
                onChange={(e) => {
                  setSuspendedOnly(e.target.checked);
                  setPage(0);
                }}
              />
              Suspended only
            </label>
            <label className="flex flex-col text-xs text-muted-foreground">
              Membership
              <select
                data-testid="admin-users-membership-filter"
                value={membershipFilter}
                onChange={(e) => {
                  setMembershipFilter(e.target.value as "" | "free" | "paid");
                  setPage(0);
                }}
                className="h-9 rounded-md border border-border bg-card px-2 text-sm text-foreground"
              >
                <option value="">Any</option>
                <option value="free">Free users</option>
                <option value="paid">Paid members</option>
              </select>
            </label>
            <label className="flex flex-col text-xs text-muted-foreground">
              Account kind
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as any)}
                className="h-9 rounded-md border border-border bg-card px-2 text-sm text-foreground"
              >
                <option value="">Any</option>
                <option value="real">Real</option>
                <option value="internal">Internal</option>
                <option value="test">Test</option>
                <option value="needs_classification">Needs classification</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground/80">
              <input
                type="checkbox"
                checked={includeInternalTest}
                onChange={(e) => setIncludeInternalTest(e.target.checked)}
              />
              Include internal/test
            </label>
          </div>

          <div className="rounded-lg border border-border bg-emerald-950/20 px-3 py-2 text-xs text-muted-foreground">
            Real-player metrics exclude Internal, Test and Needs classification accounts by default.
            Review unclassified accounts before using growth screenshots or Showcase Mode.
            {countsQ.data ? (
              <span className="ml-2 text-muted-foreground">
                (Real {countsQ.data.counts.real} · Internal {countsQ.data.counts.internal} · Test{" "}
                {countsQ.data.counts.test} · Needs {countsQ.data.counts.needs_classification})
              </span>
            ) : null}
          </div>

          {integrityQ.data && integrityQ.data.orphanCount > 0 ? (
            <div className="rounded-lg border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-100/80">
              <div className="flex items-center justify-between gap-3">
                <span>
                  <strong>Profile integrity:</strong> {integrityQ.data.orphanCount} historical
                  profile record(s) have no active auth identity and are excluded from real-player
                  metrics. These records need controlled retention/remediation review; nothing is
                  auto-modified.
                </span>
                <button
                  type="button"
                  onClick={() => setIntegrityOpen((v) => !v)}
                  className="rounded-md border border-amber-800/60 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-900/30"
                >
                  {integrityOpen ? "Hide" : "View"} details
                </button>
              </div>
              {integrityOpen ? (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead className="text-amber-200/60">
                      <tr>
                        <th className="px-2 py-1 text-left">Profile ID</th>
                        <th className="px-2 py-1 text-left">Created</th>
                        <th className="px-2 py-1 text-left">Auth identity</th>
                        <th className="px-2 py-1 text-left">Sessions hosted</th>
                        <th className="px-2 py-1 text-left">Participations</th>
                        <th className="px-2 py-1 text-left">Support threads</th>
                      </tr>
                    </thead>
                    <tbody>
                      {integrityQ.data.orphans.map((o) => (
                        <tr key={o.profile_id} className="border-t border-amber-900/30">
                          <td className="px-2 py-1 font-mono text-amber-100/80">
                            {o.profile_id.slice(0, 8)}…
                          </td>
                          <td className="px-2 py-1">
                            {new Date(o.created_at).toISOString().slice(0, 10)}
                          </td>
                          <td className="px-2 py-1">
                            {o.has_auth_identity ? "linked" : "missing"}
                          </td>
                          <td className="px-2 py-1">{o.related_sessions}</td>
                          <td className="px-2 py-1">{o.related_participations}</td>
                          <td className="px-2 py-1">{o.related_support_threads}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-lg border border-border bg-emerald-950/20">
            <p className="px-3 pt-2 text-[11px] text-muted-foreground sm:hidden">Swipe the directory sideways to view account details and actions.</p>
            <div className="max-w-full overflow-x-auto" role="region" tabIndex={0} aria-label="Player directory table. Scroll horizontally for more columns.">
            <Table data-testid="admin-users-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead>Account kind</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Account state</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQ.isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                      Loading…
                    </TableCell>
                  </TableRow>
                )}
                {!listQ.isLoading && visibleRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                      No players match.
                    </TableCell>
                  </TableRow>
                )}
                {visibleRows.map((r) => {
                  const handle = r.username || r.id;
                  const suspended = !!r.suspension;
                  const kind = kindByUser[r.id] ?? "needs_classification";
                  return (
                    <TableRow
                      key={r.id}
                      className="hover:bg-emerald-900/20"
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            userId={r.id}
                            avatarUrl={r.avatar_url}
                            displayName={r.display_name || r.username || undefined}
                            size={32}
                            tier={tierByUser[r.id] ?? null}
                            noOpen
                          />
                          <div>
                            <div className="text-sm font-medium text-foreground">
                              {r.display_name || r.username || "—"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              @{r.username ?? r.id.slice(0, 8)}
                            </div>
                            <button
                              type="button"
                              title={r.id}
                              aria-label={`Copy immutable account UUID for @${r.username ?? "player"}`}
                              className="mt-1 rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                              onClick={() => void navigator.clipboard.writeText(r.id)
                                .then(() => toast.success("Account UUID copied"))
                                .catch(() => toast.error("Could not copy account UUID"))}
                            >
                              ID {r.id.slice(0, 8)} · Copy
                            </button>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col items-start gap-1">
                          {kindBadge(kind)}
                          <select
                            value={kind}
                            disabled={classifyMut.isPending}
                            onChange={(e) => {
                              const next = e.target.value as any;
                              if (next === kind) return;
                              const reason = window.prompt(
                                `Reclassify ${r.display_name || r.username || r.id.slice(0, 8)} as "${next}". Optional short reason:`,
                                "",
                              );
                              if (reason === null) return;
                              classifyMut.mutate({
                                userId: r.id,
                                kind: next,
                                reason: reason.trim() || null,
                              });
                            }}
                            className="h-6 rounded border border-border bg-card px-1 text-[10px] text-foreground"
                          >
                            <option value="real">Real</option>
                            <option value="internal">Internal</option>
                            <option value="test">Test</option>
                            <option value="needs_classification">Needs classification</option>
                          </select>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{r.city ?? "—"}</TableCell>
                      <TableCell className="text-xs">
                        {(r.roles ?? []).length ? (
                          <div className="flex flex-wrap gap-1">
                            {r.roles.map((role: string) => (
                              <span
                                key={role}
                                className="rounded bg-emerald-900/50 px-1.5 py-0.5 text-muted-foreground"
                              >
                                {role}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">user</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {suspended ? (
                          <span className="inline-flex items-center gap-1 rounded bg-red-900/40 px-2 py-0.5 text-xs text-red-200">
                            <Ban className="h-3 w-3" /> Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-900/40 px-2 py-0.5 text-xs text-muted-foreground">
                            <CheckCircle2 className="h-3 w-3" /> Active
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          <Button size="sm" onClick={() => setOpenUserId(r.id)}>
                            Open command sheet
                          </Button>
                          <Link
                            to={"/u/$handle" as any}
                            params={{ handle } as any}
                            className="inline-flex items-center gap-1 text-xs text-emerald-300/70 underline underline-offset-2"
                            title="External public profile preview"
                          >
                            Public <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div>
              {total > 0
                ? `Showing ${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, total)} of ${total}`
                : "0 results"}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="live">
          <LivePlayerPulse
            includeInternalTest={includeInternalTest}
            onToggleInternalTest={setIncludeInternalTest}
            onOpenPlayer={(id) => setOpenUserId(id)}
          />
        </TabsContent>

        <TabsContent value="atlas">
          <GrowthAtlas
            includeInternalTest={includeInternalTest}
            onToggleInternalTest={setIncludeInternalTest}
          />
        </TabsContent>

        <TabsContent value="insights">
          <UsersAnalytics />
        </TabsContent>
      </Tabs>

      <PlayerCommandSheet
        userId={openUserId}
        sheetTab={sheetTab}
        onSheetTabChange={setSheetTab}
        onClose={() => setOpenUserId(null)}
        detailFn={detailFn}
        extrasFn={extrasFn}
        onSuspend={(userId, reason) => suspendMut.mutate({ userId, action: "suspend", reason })}
        onLift={(userId) => suspendMut.mutate({ userId, action: "lift" })}
        onRevoke={(user_id, role) => revokeMut.mutate({ user_id, role })}
        onGrant={(email, role) => grantMut.mutate({ email, role })}
      />
    </div>
  );
}

function PendingTabNotice({
  title,
  reason,
  children,
}: {
  title: string;
  reason: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-amber-900/40 bg-amber-950/20 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
        <div className="space-y-1">
          <div className="text-sm font-semibold text-amber-100">{title} — wiring in progress</div>
          <p className="text-xs text-amber-200/70">{reason}</p>
          <p className="text-[11px] text-amber-200/50">
            Not shown as “Live” or “Healthy” until its exact source and freshness prove it.
          </p>
        </div>
      </div>
      {children}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Player Command Sheet — in-admin, replaces the old drawer + window.prompt flow.
// -----------------------------------------------------------------------------

function PlayerCommandSheet({
  userId,
  sheetTab,
  onSheetTabChange,
  onClose,
  detailFn,
  extrasFn,
  onSuspend,
  onLift,
  onRevoke,
  onGrant,
}: {
  userId: string | null;
  sheetTab: PccSheet;
  onSheetTabChange: (t: PccSheet) => void;
  onClose: () => void;
  detailFn: any;
  extrasFn: any;
  onSuspend: (userId: string, reason: string) => void;
  onLift: (userId: string) => void;
  onRevoke: (user_id: string, role: any) => void;
  onGrant: (email: string, role: any) => void;
}) {
  const open = !!userId;
  const setSheetTab = onSheetTabChange;
  const [suspendOpen, setSuspendOpen] = useState(false);

  const detailQ = useQuery({
    enabled: open && Boolean(userId),
    queryKey: ["admin-user-detail", userId],
    queryFn: () => (userId ? detailFn({ data: { userId } }) : Promise.resolve(null)),
  });
  const extrasQ = useQuery({
    enabled: open && Boolean(userId),
    queryKey: ["admin-user-extras", userId],
    queryFn: () => (userId ? extrasFn({ data: { userId } }) : Promise.resolve(null)),
  });

  const detail: any = detailQ.data;
  const extras: any = extrasQ.data;
  const suspended = !!detail?.activeSuspension;

  const handle = detail?.profile?.username || userId || "";
  const displayName = detail?.profile?.display_name || detail?.profile?.username || "Player";

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <SheetTitle className="text-foreground">{displayName}</SheetTitle>
              <button
                onClick={onClose}
                className="rounded p-1 text-muted-foreground hover:bg-emerald-900/40"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SheetDescription className="text-xs text-muted-foreground">
              @{handle} · {extras?.email ?? detail?.email ?? "no email on file"}
            </SheetDescription>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              {suspended ? (
                <span className="inline-flex items-center gap-1 rounded bg-red-900/40 px-1.5 py-0.5 text-red-200">
                  <Ban className="h-3 w-3" /> Suspended
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-900/40 px-1.5 py-0.5 text-muted-foreground">
                  <CheckCircle2 className="h-3 w-3" /> Active
                </span>
              )}
              {extras?.lastSeen?.last_seen_at && (
                <span className="text-muted-foreground">
                  Last seen {new Date(extras.lastSeen.last_seen_at).toLocaleString()}
                </span>
              )}
              {detail?.profile?.city && (
                <span className="text-muted-foreground">· {detail.profile.city}</span>
              )}
            </div>
          </SheetHeader>

          {detailQ.isLoading || extrasQ.isLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : detailQ.isError || extrasQ.isError ? (
            <div className="space-y-3 py-8 text-center">
              <p className="text-sm text-destructive">Failed to load this player.</p>
              <p className="text-xs text-muted-foreground">
                Nothing was changed. Try the request again.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void Promise.all([detailQ.refetch(), extrasQ.refetch()])
                }
              >
                Try again
              </Button>
            </div>
          ) : !detail ? (
            <div className="py-8 text-center text-sm text-destructive">
              Could not load this player.
            </div>
          ) : (
            <Tabs value={sheetTab} onValueChange={(v) => setSheetTab(v as any)} className="mt-4">
              <TabsList className="w-full justify-start overflow-x-auto bg-card">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="activity">
                  <Activity className="mr-1 h-3 w-3" /> Activity
                </TabsTrigger>
                <TabsTrigger value="journey">
                  <Activity className="mr-1 h-3 w-3" /> Journey
                </TabsTrigger>
                <TabsTrigger value="sessions">
                  <CalendarDays className="mr-1 h-3 w-3" /> Sessions & Clubs
                </TabsTrigger>
                <TabsTrigger value="payments">
                  <CreditCard className="mr-1 h-3 w-3" /> Payments & Orders
                </TabsTrigger>
                <TabsTrigger value="support">
                  <MessageSquare className="mr-1 h-3 w-3" /> Support
                </TabsTrigger>
                <TabsTrigger value="errors">
                  <BugPlay className="mr-1 h-3 w-3" /> Errors
                </TabsTrigger>
                <TabsTrigger value="safety">
                  <Shield className="mr-1 h-3 w-3" /> Safety
                </TabsTrigger>
                <TabsTrigger value="roles">
                  <UserCog className="mr-1 h-3 w-3" /> Roles
                </TabsTrigger>
                <TabsTrigger value="lifecycle">
                  <Heart className="mr-1 h-3 w-3" /> Lifecycle
                </TabsTrigger>
              </TabsList>

              <div className="mt-3">
                <AdminSurfaceGuide entryId={`pcc-${sheetTab}`} />
              </div>

              <TabsContent value="overview" className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Hosted" value={detail.counts?.sessionsHosted ?? 0} />
                  <Stat label="Joined" value={detail.counts?.sessionsJoined ?? 0} />
                  <Stat label="Payments" value={detail.counts?.payments ?? 0} />
                  <Stat label="Clubs" value={extras?.clubsCount ?? 0} />
                  <Stat label="Orders" value={extras?.ordersCount ?? 0} />
                  <Stat label="Reports" value={extras?.reportsAgainst ?? 0} />
                </div>
                <div className="rounded-md border border-border bg-emerald-950/30 p-3 text-xs">
                  <div className="mb-2 font-semibold uppercase text-muted-foreground">
                    Notification opt-in (source: profiles_private)
                  </div>
                  {extras?.notifOptIn ? (
                    <ul className="space-y-1 text-foreground">
                      <li>Sessions: {String(extras.notifOptIn.notif_sessions)}</li>
                      <li>Clubs: {String(extras.notifOptIn.notif_clubs)}</li>
                      <li>Reminders: {String(extras.notifOptIn.reminders_enabled)}</li>
                      <li>
                        Prayer reminders: {String(extras.notifOptIn.prayer_reminders_enabled)}
                      </li>
                    </ul>
                  ) : (
                    <div className="text-muted-foreground">No private preferences row.</div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={"/u/$handle" as any}
                    params={{ handle } as any}
                    className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs text-emerald-300/80 hover:bg-emerald-900/30"
                    title="External public profile preview"
                  >
                    Preview public profile <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </TabsContent>

              <TabsContent value="activity" className="mt-0">
                <PccActivityTab userId={userId!} />
              </TabsContent>

              <TabsContent value="journey" className="mt-0">
                <PccJourneyTab userId={userId!} />
              </TabsContent>

              <TabsContent value="sessions" className="mt-0">
                <PccSessionsTab userId={userId!} />
              </TabsContent>

              <TabsContent value="payments" className="mt-0">
                <PccPaymentsTab userId={userId!} />
              </TabsContent>

              <TabsContent value="support" className="mt-4">
                <PccSupportTab userId={userId!} />
              </TabsContent>

              <TabsContent value="errors" className="mt-4 space-y-3">
                <PccErrorsTab userId={userId!} />
              </TabsContent>

              <TabsContent value="safety" className="mt-4 space-y-3">
                {suspended ? (
                  <div className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-100">
                    <div className="font-semibold">Currently suspended</div>
                    <div>{detail.activeSuspension.reason ?? "(no reason recorded)"}</div>
                    <div className="opacity-70">
                      since {new Date(detail.activeSuspension.suspended_at).toLocaleString()}
                    </div>
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const ok = window.confirm(
                            `Lift suspension for ${displayName}? This is audited.`,
                          );
                          if (ok) onLift(userId!);
                        }}
                      >
                        Lift suspension
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-border bg-emerald-950/30 p-3 text-xs">
                    <div className="mb-1 font-semibold text-foreground">Account is active</div>
                    <div className="text-muted-foreground">
                      Suspending blocks the player from joining sessions and posting. The action
                      writes an audit row via <code>setUserSuspension</code>.
                    </div>
                    <div className="mt-3">
                      <Button size="sm" variant="destructive" onClick={() => setSuspendOpen(true)}>
                        <Ban className="mr-1 h-3 w-3" /> Suspend player…
                      </Button>
                    </div>
                  </div>
                )}
                <div className="rounded-md border border-border bg-emerald-950/20 p-3 text-xs text-muted-foreground">
                  Reports against this account:{" "}
                  <span className="font-semibold text-foreground">
                    {extras?.reportsAgainst ?? 0}
                  </span>
                  . Full moderation workflow lives at{" "}
                  <Link
                    to={"/admin/reports" as any}
                    className="text-emerald-300 underline underline-offset-2"
                  >
                    /admin/reports
                  </Link>
                  .
                </div>
              </TabsContent>

              <TabsContent value="roles" className="mt-4 space-y-3">
                <div className="rounded-md border border-border bg-emerald-950/30 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                    Current roles
                  </div>
                  <div className="mb-3 flex flex-wrap gap-1">
                    {(detail.roles ?? []).length === 0 && (
                      <span className="text-xs text-muted-foreground">user</span>
                    )}
                    {(detail.roles ?? []).map((role: string) => (
                      <span
                        key={role}
                        className="inline-flex items-center gap-1 rounded bg-emerald-900/40 px-1.5 py-0.5 text-xs text-foreground"
                      >
                        <Shield className="h-3 w-3" /> {role}
                        <button
                          className="ml-1 text-red-300 hover:text-red-200"
                          onClick={() => {
                            if (window.confirm(`Revoke ${role} from ${displayName}?`)) {
                              onRevoke(userId!, role);
                            }
                          }}
                          title={`Revoke ${role}`}
                        >
                          <ShieldOff className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <GrantRoleForm
                    defaultEmail={extras?.email ?? detail.email ?? ""}
                    onGrant={onGrant}
                  />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Grants go through <code>grantAdminByEmail</code> (server-authorized, audited).
                    Self-revoke is blocked upstream.
                  </p>
                </div>
              </TabsContent>

              <TabsContent value="lifecycle" className="mt-0">
                <PccLifecycleTab userId={userId!} />
              </TabsContent>
            </Tabs>
          )}
        </SheetContent>
      </Sheet>

      <SuspendPlayerDialog
        open={suspendOpen}
        playerName={displayName}
        onOpenChange={setSuspendOpen}
        onConfirm={(reason) => {
          if (userId) onSuspend(userId, reason);
          setSuspendOpen(false);
        }}
      />
    </>
  );
}

function SuspendPlayerDialog({
  open,
  onOpenChange,
  playerName,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  playerName: string;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const canConfirm = reason.trim().length >= 4 && confirmName.trim() === playerName.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setReason("");
          setConfirmName("");
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-200">
            <Ban className="h-4 w-4" /> Suspend {playerName}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Suspension blocks session joins and posting immediately. This action is written to the
            audit log via <code>setUserSuspension</code>. Reason is required and stored.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-xs">
            <span className="mb-1 block text-muted-foreground">Reason (min. 4 chars, stored)</span>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="e.g. Repeated harassment reports on session #123"
            />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-muted-foreground">
              Type <span className="font-semibold text-muted-foreground">{playerName}</span> to confirm
            </span>
            <Input
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={playerName}
            />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!canConfirm}
            onClick={() => onConfirm(reason.trim())}
          >
            Suspend player
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-border bg-card p-2 text-center">
      <div className="text-lg font-semibold text-foreground">{value}</div>
      <div className="text-[10px] uppercase text-muted-foreground">{label}</div>
    </div>
  );
}

function GrantRoleForm({
  defaultEmail,
  onGrant,
}: {
  defaultEmail: string;
  onGrant: (email: string, role: any) => void;
}) {
  const [role, setRole] = useState<"admin" | "moderator" | "store_manager">("moderator");
  return (
    <div className="flex items-center gap-2">
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as any)}
        className="h-8 rounded-md border bg-background px-2 text-xs"
      >
        <option value="moderator">moderator</option>
        <option value="store_manager">store_manager</option>
        <option value="admin">admin</option>
      </select>
      <Button
        size="sm"
        disabled={!defaultEmail}
        onClick={() => {
          if (!defaultEmail) return;
          if (window.confirm(`Grant ${role} to ${defaultEmail}?`)) onGrant(defaultEmail, role);
        }}
      >
        Grant
      </Button>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import { TabGuide } from "@/components/admin/TabGuide";
import {
  listAdminUsers,
  getAdminUserDetail,
  getAdminUserExtras,
  setUserSuspension,
  revokeAdminRole,
  grantAdminByEmail,
} from "@/lib/admin-users.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
} from "@/components/ui/sheet";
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
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UsersGlobe } from "@/components/admin/UsersGlobe";
import { UsersAnalytics } from "@/components/admin/UsersAnalytics";

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "Users · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.users.beforeLoad", location.pathname);
  },
  component: AdminUsersPage,
});

const PAGE_SIZE = 25;

function AdminUsersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [city, setCity] = useState("");
  const [signupSince, setSignupSince] = useState("");
  const [suspendedOnly, setSuspendedOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [openUserId, setOpenUserId] = useState<string | null>(null);

  const listFn = useServerFn(listAdminUsers);
  const detailFn = useServerFn(getAdminUserDetail);
  const extrasFn = useServerFn(getAdminUserExtras);
  const suspendFn = useServerFn(setUserSuspension);
  const revokeFn = useServerFn(revokeAdminRole);
  const grantFn = useServerFn(grantAdminByEmail);

  const queryKey = ["admin-users", search, city, signupSince, suspendedOnly, page];
  const listQ = useQuery({
    queryKey,
    queryFn: () =>
      listFn({
        data: {
          search: search || undefined,
          city: city || undefined,
          signupSince: signupSince ? new Date(signupSince).toISOString() : undefined,
          suspended: suspendedOnly || undefined,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
      }),
  });

  const suspendMut = useMutation({
    mutationFn: (vars: { userId: string; action: "suspend" | "lift"; reason?: string }) =>
      suspendFn({ data: vars }),
    onSuccess: () => {
      toast.success("Suspension updated");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-user-detail"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const revokeMut = useMutation({
    mutationFn: (vars: { user_id: string; role: any }) => revokeFn({ data: vars }),
    onSuccess: () => {
      toast.success("Role revoked");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-user-detail"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const grantMut = useMutation({
    mutationFn: (vars: { email: string; role: any }) => grantFn({ data: vars }),
    onSuccess: (res: any) => {
      if (res?.ok) {
        toast.success("Role granted");
        qc.invalidateQueries({ queryKey: ["admin-users"] });
        qc.invalidateQueries({ queryKey: ["admin-user-detail"] });
      } else {
        toast.message("No account found for that email");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const rows: any[] = listQ.data?.rows ?? [];
  const total: number = listQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-emerald-50">Users</h1>
        <p className="mt-1 text-xs text-emerald-200/60">
          Search and manage every ILWIR account: open profiles, suspend abusive users,
          grant or revoke staff roles, and inspect their session / order / report history.
        </p>
      </div>

      <TabGuide tab="users" />

      <Tabs defaultValue="list" className="space-y-4">
        <TabsList className="bg-emerald-950/40 border border-emerald-900/40">
          <TabsTrigger value="list" className="data-[state=active]:bg-emerald-900/60 data-[state=active]:text-emerald-50">
            <ListIcon className="mr-1.5 h-3.5 w-3.5" /> List
          </TabsTrigger>
          <TabsTrigger value="map" className="data-[state=active]:bg-emerald-900/60 data-[state=active]:text-emerald-50">
            <GlobeIcon className="mr-1.5 h-3.5 w-3.5" /> Map
          </TabsTrigger>
          <TabsTrigger value="analytics" className="data-[state=active]:bg-emerald-900/60 data-[state=active]:text-emerald-50">
            <BarChart3 className="mr-1.5 h-3.5 w-3.5" /> Analytics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="space-y-4">

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-emerald-900/40 bg-emerald-950/30 p-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput.trim());
            setPage(0);
          }}
        >
          <label className="flex flex-col text-xs text-emerald-200/60">
            Search
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-emerald-200/40" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="name or @username"
                className="h-9 w-64 pl-8"
                data-testid="admin-users-search"
              />
            </div>
          </label>
          <Button type="submit" className="h-9">Apply</Button>
        </form>
        <label className="flex flex-col text-xs text-emerald-200/60">
          City
          <Input
            value={city}
            onChange={(e) => { setCity(e.target.value); setPage(0); }}
            placeholder="e.g. Kuala Lumpur"
            className="h-9 w-48"
          />
        </label>
        <label className="flex flex-col text-xs text-emerald-200/60">
          Signed up since
          <Input
            type="date"
            value={signupSince}
            onChange={(e) => { setSignupSince(e.target.value); setPage(0); }}
            className="h-9 w-44"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-emerald-200/80">
          <input
            type="checkbox"
            checked={suspendedOnly}
            onChange={(e) => { setSuspendedOnly(e.target.checked); setPage(0); }}
          />
          Suspended only
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-emerald-900/40 bg-emerald-950/20">
        <Table data-testid="admin-users-table">
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>City</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listQ.isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-emerald-200/50">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!listQ.isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-emerald-200/50">
                  No users match.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => {
              const handle = r.username || r.id;
              const suspended = !!r.suspension;
              return (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {r.avatar_url ? (
                        <img
                          src={r.avatar_url}
                          alt=""
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="h-8 w-8 rounded-full bg-emerald-900/60" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-emerald-50">
                          {r.display_name || r.username || "—"}
                        </div>
                        <div className="text-xs text-emerald-200/50">
                          @{r.username ?? r.id.slice(0, 8)}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-emerald-200/70">{r.city ?? "—"}</TableCell>
                  <TableCell className="text-xs">
                    {(r.roles ?? []).length ? (
                      <div className="flex flex-wrap gap-1">
                        {r.roles.map((role: string) => (
                          <span
                            key={role}
                            className="rounded bg-emerald-900/50 px-1.5 py-0.5 text-emerald-200"
                          >
                            {role}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-emerald-200/40">user</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {suspended ? (
                      <span className="inline-flex items-center gap-1 rounded bg-red-900/40 px-2 py-0.5 text-xs text-red-200">
                        <Ban className="h-3 w-3" /> Suspended
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-900/40 px-2 py-0.5 text-xs text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" /> Active
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-emerald-200/60">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Link
                        to={"/u/$handle" as any}
                        params={{ handle } as any}
                        className="inline-flex items-center gap-1 text-xs text-emerald-300 underline underline-offset-2"
                      >
                        Profile <ExternalLink className="h-3 w-3" />
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setOpenUserId(r.id)}
                      >
                        Details
                      </Button>
                      {suspended ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            suspendMut.mutate({ userId: r.id, action: "lift" })
                          }
                        >
                          Unsuspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            const reason = window.prompt("Reason for suspension?") ?? "";
                            if (!reason.trim()) return;
                            suspendMut.mutate({
                              userId: r.id,
                              action: "suspend",
                              reason: reason.trim(),
                            });
                          }}
                        >
                          Suspend
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-xs text-emerald-200/60">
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

      <UserDetailDrawer
        userId={openUserId}
        onClose={() => setOpenUserId(null)}
        detailFn={detailFn}
        extrasFn={extrasFn}
        onRevoke={(user_id, role) => revokeMut.mutate({ user_id, role })}
        onGrant={(email, role) => grantMut.mutate({ email, role })}
      />
        </TabsContent>

        <TabsContent value="map">
          <UsersGlobe />
        </TabsContent>

        <TabsContent value="analytics">
          <UsersAnalytics />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function UserDetailDrawer({
  userId,
  onClose,
  detailFn,
  extrasFn,
  onRevoke,
  onGrant,
}: {
  userId: string | null;
  onClose: () => void;
  detailFn: any;
  extrasFn: any;
  onRevoke: (user_id: string, role: any) => void;
  onGrant: (email: string, role: any) => void;
}) {
  const open = !!userId;

  const detailQ = useQuery({
    enabled: open,
    queryKey: ["admin-user-detail", userId],
    queryFn: () => detailFn({ data: { userId: userId! } }),
  });
  const extrasQ = useQuery({
    enabled: open,
    queryKey: ["admin-user-extras", userId],
    queryFn: () => extrasFn({ data: { userId: userId! } }),
  });

  const detail: any = detailQ.data;
  const extras: any = extrasQ.data;

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <SheetContent className="w-full max-w-md overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>User detail</SheetTitle>
        </SheetHeader>

        {detailQ.isLoading || extrasQ.isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : !detail ? (
          <div className="py-8 text-center text-sm text-destructive">
            Could not load user.
          </div>
        ) : (
          <div className="mt-4 space-y-4 text-sm">
            <div>
              <div className="text-base font-semibold">
                {detail.profile?.display_name || detail.profile?.username || "—"}
              </div>
              <div className="text-xs text-muted-foreground">
                @{detail.profile?.username ?? userId} · {extras?.email ?? detail.email ?? "no email"}
              </div>
              {extras?.lastSeen?.last_seen_at && (
                <div className="text-xs text-muted-foreground">
                  Last seen {new Date(extras.lastSeen.last_seen_at).toLocaleString()}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Stat label="Hosted" value={detail.counts?.sessionsHosted ?? 0} />
              <Stat label="Joined" value={detail.counts?.sessionsJoined ?? 0} />
              <Stat label="Payments" value={detail.counts?.payments ?? 0} />
              <Stat label="Clubs" value={extras?.clubsCount ?? 0} />
              <Stat label="Orders" value={extras?.ordersCount ?? 0} />
              <Stat label="Reports" value={extras?.reportsAgainst ?? 0} />
            </div>

            <div className="rounded-md border p-3">
              <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Notification opt-in
              </div>
              {extras?.notifOptIn ? (
                <ul className="space-y-1 text-xs">
                  <li>Sessions: {String(extras.notifOptIn.notif_sessions)}</li>
                  <li>Clubs: {String(extras.notifOptIn.notif_clubs)}</li>
                  <li>Reminders: {String(extras.notifOptIn.reminders_enabled)}</li>
                  <li>Prayer reminders: {String(extras.notifOptIn.prayer_reminders_enabled)}</li>
                </ul>
              ) : (
                <div className="text-xs text-muted-foreground">No private preferences row.</div>
              )}
            </div>

            <div className="rounded-md border p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  Roles
                </span>
              </div>
              <div className="mb-3 flex flex-wrap gap-1">
                {(detail.roles ?? []).length === 0 && (
                  <span className="text-xs text-muted-foreground">user</span>
                )}
                {(detail.roles ?? []).map((role: string) => (
                  <span
                    key={role}
                    className="inline-flex items-center gap-1 rounded bg-emerald-900/40 px-1.5 py-0.5 text-xs"
                  >
                    <Shield className="h-3 w-3" /> {role}
                    <button
                      className="ml-1 text-red-300 hover:text-red-200"
                      onClick={() => onRevoke(userId!, role)}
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
            </div>

            {detail.activeSuspension && (
              <div className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-200">
                <div className="font-semibold">Currently suspended</div>
                <div>{detail.activeSuspension.reason ?? "(no reason)"}</div>
                <div className="opacity-70">
                  since {new Date(detail.activeSuspension.suspended_at).toLocaleString()}
                </div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border p-2 text-center">
      <div className="text-lg font-semibold">{value}</div>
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
        onClick={() => defaultEmail && onGrant(defaultEmail, role)}
      >
        Grant
      </Button>
    </div>
  );
}

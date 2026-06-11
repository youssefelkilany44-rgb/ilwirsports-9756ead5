import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import {
  listAdminUsers,
  getAdminUserDetail,
  setUserSuspension,
} from "@/lib/admin.functions";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Shield, ShieldOff, ExternalLink, User as UserIcon } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "Users · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminUsersPage,
});

const PAGE_SIZE = 25;

function AdminUsersPage() {
  const qc = useQueryClient();
  const list = useServerFn(listAdminUsers);
  const detail = useServerFn(getAdminUserDetail);
  const setSusp = useServerFn(setUserSuspension);

  const [search, setSearch] = useState("");
  const [role, setRole] = useState<string>("all");
  const [city, setCity] = useState("");
  const [signupSince, setSignupSince] = useState("");
  const [suspended, setSuspended] = useState(false);
  const [page, setPage] = useState(0);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);

  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      role: role === "all" ? undefined : role,
      city: city.trim() || undefined,
      signupSince: signupSince || undefined,
      suspended: suspended || undefined,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    }),
    [search, role, city, signupSince, suspended, page],
  );

  const usersQ = useQuery({
    queryKey: ["admin-users", filters],
    queryFn: () => list({ data: filters }),
  });

  const detailQ = useQuery({
    queryKey: ["admin-user-detail", activeUserId],
    queryFn: () => detail({ data: { userId: activeUserId! } }),
    enabled: !!activeUserId,
  });

  const suspendMut = useMutation({
    mutationFn: (vars: {
      userId: string;
      action: "suspend" | "lift";
      reason?: string;
    }) => setSusp({ data: vars }),
    onSuccess: () => {
      toast.success("Suspension updated");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-user-detail", activeUserId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const total = usersQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="px-4 py-6 md:px-8">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-emerald-50">Users</h1>
          <p className="text-sm text-emerald-200/60">
            All registered users, roles, and suspensions.
          </p>
        </div>
      </header>

      <AdminTabGuide
        title="Users directory"
        storageKey="users"
        summary="Find any user across the platform and act on their account. Use filters to narrow by role, city, signup window, or active suspension."
        bullets={[
          "Click any row to open a drawer with full profile data, activity counts, and suspension controls.",
          "Suspensions are written to user_suspensions with an audit trail of who suspended and why.",
          "Use the public profile link to verify what other users see.",
        ]}
      />

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-6">
        <div className="md:col-span-2">
          <Label className="text-xs text-emerald-200/60">Search</Label>
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder="username or display name"
          />
        </div>
        <div>
          <Label className="text-xs text-emerald-200/60">Role</Label>
          <Select
            value={role}
            onValueChange={(v) => {
              setRole(v);
              setPage(0);
            }}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="moderator">Moderator</SelectItem>
              <SelectItem value="store_manager">Store manager</SelectItem>
              <SelectItem value="tournament_manager">Tournament manager</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-emerald-200/60">City</Label>
          <Input
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(0);
            }}
            placeholder="e.g. Kuala Lumpur"
          />
        </div>
        <div>
          <Label className="text-xs text-emerald-200/60">Signed up since</Label>
          <Input
            type="date"
            value={signupSince}
            onChange={(e) => {
              setSignupSince(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 text-sm text-emerald-100">
            <input
              type="checkbox"
              checked={suspended}
              onChange={(e) => {
                setSuspended(e.target.checked);
                setPage(0);
              }}
              className="h-4 w-4 rounded border-emerald-700 bg-emerald-950"
            />
            Suspended only
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-emerald-900/30 bg-black/40">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>City</TableHead>
              <TableHead>Signed up</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usersQ.isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-emerald-200/50">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {usersQ.isError && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-rose-300">
                  {(usersQ.error as any)?.message ?? "Failed to load"}
                </TableCell>
              </TableRow>
            )}
            {!usersQ.isLoading && (usersQ.data?.rows ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-emerald-200/50">
                  No users match these filters.
                </TableCell>
              </TableRow>
            )}
            {(usersQ.data?.rows ?? []).map((u: any) => (
              <TableRow
                key={u.id}
                className="cursor-pointer transition hover:bg-emerald-500/5"
                onClick={() => setActiveUserId(u.id)}
              >
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-emerald-900/40 text-xs font-bold text-emerald-200">
                      {u.avatar_url ? (
                        <img src={u.avatar_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        (u.display_name?.[0] ?? u.username?.[0] ?? "?").toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-emerald-50">
                        {u.display_name ?? u.username ?? "(no name)"}
                      </p>
                      <p className="truncate text-xs text-emerald-200/50">
                        @{u.username ?? "—"}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {(u.roles ?? []).length === 0 ? (
                      <span className="text-xs text-emerald-200/40">user</span>
                    ) : (
                      u.roles.map((r: string) => (
                        <Badge key={r} variant="secondary" className="text-[10px]">
                          {r}
                        </Badge>
                      ))
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-emerald-200/70">
                  {u.city ?? "—"}
                </TableCell>
                <TableCell className="text-xs text-emerald-200/60">
                  {u.created_at ? new Date(u.created_at).toLocaleDateString() : "—"}
                </TableCell>
                <TableCell>
                  {u.suspension ? (
                    <Badge className="bg-rose-500/20 text-rose-200">Suspended</Badge>
                  ) : (
                    <Badge variant="outline" className="border-emerald-500/30 text-emerald-200">
                      Active
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="mt-3 flex items-center justify-between text-xs text-emerald-200/60">
        <span>
          {total.toLocaleString()} user{total === 1 ? "" : "s"} · page {page + 1} of {totalPages}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>

      {/* Detail drawer */}
      <Sheet
        open={!!activeUserId}
        onOpenChange={(o) => !o && setActiveUserId(null)}
      >
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>User detail</SheetTitle>
            <SheetDescription>Profile, activity, and moderation.</SheetDescription>
          </SheetHeader>

          {detailQ.isLoading && (
            <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
          )}
          {detailQ.data && (
            <UserDrawerBody
              data={detailQ.data}
              onSuspend={(reason) =>
                suspendMut.mutate({
                  userId: activeUserId!,
                  action: "suspend",
                  reason,
                })
              }
              onLift={() =>
                suspendMut.mutate({ userId: activeUserId!, action: "lift" })
              }
              busy={suspendMut.isPending}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function UserDrawerBody({
  data,
  onSuspend,
  onLift,
  busy,
}: {
  data: any;
  onSuspend: (reason: string) => void;
  onLift: () => void;
  busy: boolean;
}) {
  const p = data.profile ?? {};
  const [reason, setReason] = useState("");
  const suspended = !!data.activeSuspension;

  return (
    <div className="mt-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-emerald-900/40 text-lg font-bold text-emerald-200">
          {p.avatar_url ? (
            <img src={p.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <UserIcon className="h-6 w-6" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">
            {p.display_name ?? p.username ?? "(no name)"}
          </p>
          <p className="truncate text-xs text-muted-foreground">@{p.username ?? "—"}</p>
          <p className="truncate text-xs text-muted-foreground">{data.email ?? "—"}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Hosted" value={data.counts.sessionsHosted} />
        <Stat label="Joined" value={data.counts.sessionsJoined} />
        <Stat label="Payments" value={data.counts.payments} />
      </div>

      <div className="space-y-1 text-xs text-muted-foreground">
        <Row label="City" value={p.city ?? "—"} />
        <Row label="Bio" value={p.bio ?? "—"} />
        <Row label="Onboarded" value={p.onboarded ? "yes" : "no"} />
        <Row label="Public profile" value={p.is_public ? "yes" : "no"} />
        <Row
          label="Last sign-in"
          value={data.lastSignInAt ? new Date(data.lastSignInAt).toLocaleString() : "—"}
        />
        <Row
          label="Created"
          value={data.createdAt ? new Date(data.createdAt).toLocaleString() : "—"}
        />
        <Row label="Roles" value={(data.roles ?? []).join(", ") || "user"} />
      </div>

      {p.username && (
        <Link
          to={"/u/$handle" as any}
          params={{ handle: p.username } as any}
          className="inline-flex items-center gap-1 text-sm font-medium text-emerald-400 hover:text-emerald-300"
          target="_blank"
        >
          View as user profile <ExternalLink className="h-3 w-3" />
        </Link>
      )}

      <div className="rounded-lg border border-border p-3">
        <div className="mb-2 flex items-center gap-2">
          {suspended ? (
            <Shield className="h-4 w-4 text-rose-500" />
          ) : (
            <ShieldOff className="h-4 w-4 text-emerald-500" />
          )}
          <p className="text-sm font-semibold">
            {suspended ? "Currently suspended" : "Not suspended"}
          </p>
        </div>
        {suspended ? (
          <>
            <p className="mb-3 text-xs text-muted-foreground">
              Reason: {data.activeSuspension.reason ?? "(none)"}
              <br />
              Since: {new Date(data.activeSuspension.suspended_at).toLocaleString()}
            </p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={onLift}
              size="sm"
            >
              Lift suspension
            </Button>
          </>
        ) : (
          <>
            <Label className="text-xs">Reason</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this user being suspended?"
              className="mb-2 mt-1"
              rows={3}
            />
            <Button
              variant="destructive"
              size="sm"
              disabled={busy || !reason.trim()}
              onClick={() => onSuspend(reason.trim())}
            >
              Suspend user
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-card/60 p-3">
      <p className="text-lg font-semibold">{value.toLocaleString()}</p>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/40 py-1 last:border-0">
      <span className="font-medium text-foreground/70">{label}</span>
      <span className="truncate text-right">{value}</span>
    </div>
  );
}

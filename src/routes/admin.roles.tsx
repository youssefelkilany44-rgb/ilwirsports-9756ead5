import { createFileRoute } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { showingLabel } from "@/lib/admin-page-window";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listAdmins,
  listAdminInvites,
  createAdminInvite,
  revokeAdminInvite,
  revokeAdminRole,
  grantAdminByEmail,
} from "@/lib/admin.functions";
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
import { toast } from "sonner";
import { Copy, Mail, Shield, Trash2, X } from "lucide-react";
import { brandedUrl } from "@/lib/routes";
import { grantOutcomeMessage } from "@/lib/role-grant";

export const Route = createFileRoute("/admin/roles")({
  head: () => ({
    meta: [{ title: "Admin Roles · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AdminRolesPage,
});

function AdminRolesPage() {
  const qc = useQueryClient();
  const fetchAdmins = useServerFn(listAdmins);
  const fetchInvites = useServerFn(listAdminInvites);
  const createInviteFn = useServerFn(createAdminInvite);
  const revokeInviteFn = useServerFn(revokeAdminInvite);
  const revokeRoleFn = useServerFn(revokeAdminRole);
  const grantFn = useServerFn(grantAdminByEmail);

  const admins = useQuery({ queryKey: ["admins"], queryFn: () => fetchAdmins() });
  const invites = useQuery({ queryKey: ["admin-invites"], queryFn: () => fetchInvites() });

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<
    "admin" | "store_manager" | "moderator" | "tournament_manager"
  >("admin");

  const createMut = useMutation({
    mutationFn: (vars: { email: string; role: any }) => createInviteFn({ data: vars }),
    onSuccess: (row: any) => {
      const link = brandedUrl(`/admin/invite/${row.token}`);
      navigator.clipboard?.writeText(link).catch(() => {});
      toast.success("Invite created — link copied to clipboard");
      setEmail("");
      qc.invalidateQueries({ queryKey: ["admin-invites"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to create invite"),
  });

  const grantMut = useMutation({
    mutationFn: (vars: { email: string; role: any }) => grantFn({ data: vars }),
    onSuccess: (res: any) => {
      if (res?.ok) {
        toast.success(grantOutcomeMessage(res.outcome ?? "granted", role));
        setEmail("");
        qc.invalidateQueries({ queryKey: ["admins"] });
      } else {
        toast.message("No account found — sending an invite instead", {
          description: "An invite link will be created.",
        });
        createMut.mutate({ email: email.trim().toLowerCase(), role });
      }
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to grant role"),
  });

  const revokeMut = useMutation({
    mutationFn: (vars: { user_id: string; role: any }) => revokeRoleFn({ data: vars }),
    onSuccess: () => {
      toast.success("Role revoked");
      qc.invalidateQueries({ queryKey: ["admins"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to revoke role"),
  });

  const revokeInviteMut = useMutation({
    mutationFn: (id: string) => revokeInviteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Invite revoked");
      qc.invalidateQueries({ queryKey: ["admin-invites"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to revoke invite"),
  });

  function copyLink(token: string) {
    const link = brandedUrl(`/admin/invite/${token}`);
    navigator.clipboard.writeText(link).then(
      () => toast.success("Invite link copied"),
      () => toast.error("Copy failed"),
    );
  }

  return (
    <div className="p-6 space-y-8">
      <TabGuide tab="roles" />
      <header className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
          <Shield className="h-5 w-5 text-emerald-300" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Admin role management</h1>
          <p className="text-xs text-muted-foreground">
            Grant or revoke admin access. Invites generate a one-time link valid for 7 days.
          </p>
        </div>
      </header>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Invite new admin
        </h2>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Input
            type="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="bg-card border-border text-foreground placeholder:text-muted-foreground"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            className="rounded-md border border-border bg-card px-3 text-sm text-foreground"
          >
            <option value="admin">admin</option>
            <option value="store_manager">store_manager</option>
            <option value="moderator">moderator</option>
            <option value="tournament_manager">tournament_manager</option>
          </select>
          <Button
            disabled={!email || createMut.isPending || grantMut.isPending}
            onClick={() => {
              // Privilege grants are irreversible by UI and previously left
              // no audit trail — require an explicit confirm naming the
              // target and role.
              if (
                !window.confirm(
                  `Grant "${role}" to ${email.trim().toLowerCase()}? This elevates their privileges immediately.`,
                )
              ) {
                return;
              }
              grantMut.mutate({ email: email.trim().toLowerCase(), role });
            }}
            className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
          >
            <Mail className="h-4 w-4" />
            {grantMut.isPending || createMut.isPending ? "Working…" : "Grant or invite"}
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          If an account already exists for this email, the role is granted instantly. Otherwise an
          invite link is generated and copied to your clipboard — share it with the recipient.
        </p>
      </section>

      {(admins.error || invites.error) && (
        <StoreAdminSurfaceState
          surfaceId="roles"
          surfaceName="roles and invites"
          isLoading={false}
          error={admins.error ?? invites.error}
          onRetry={() => {
            void admins.refetch();
            void invites.refetch();
          }}
        />
      )}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Pending invites
        </h2>
        {/* 021 T030: the total is the exact server count, so the list can never look shorter than it is. */}
        {invites.data && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            {showingLabel({
              offset: invites.data.offset,
              rowCount: invites.data.rows.length,
              total: invites.data.total,
            })}
          </p>
        )}
        <div className="mt-3 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(invites.data?.rows ?? []).map((inv: any) => {
                const expired = new Date(inv.expires_at).getTime() < Date.now();
                const status = inv.used_at ? "used" : expired ? "expired" : "pending";
                return (
                  <TableRow key={inv.id}>
                    <TableCell className="text-foreground">{inv.email}</TableCell>
                    <TableCell className="text-muted-foreground/80">{inv.role}</TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {new Date(inv.expires_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <span
                        className={
                          status === "pending"
                            ? "text-emerald-300"
                            : status === "used"
                              ? "text-muted-foreground"
                              : "text-rose-300"
                        }
                      >
                        {status}
                      </span>
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      {status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copyLink(inv.token)}
                            className="border-border bg-card text-foreground hover:bg-emerald-500/10"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => revokeInviteMut.mutate(inv.id)}
                            className="border-rose-900/40 bg-card text-rose-200 hover:bg-rose-500/10"
                          >
                            <X className="h-3.5 w-3.5" /> Revoke
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!invites.data?.rows?.length && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                    No invites yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Current admins
        </h2>
        <div className="mt-3 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Granted</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(admins.data ?? []).map((a: any) => (
                <TableRow key={a.id}>
                  <TableCell className="text-foreground">
                    {a.profile?.display_name ?? a.profile?.username ?? a.user_id.slice(0, 8)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{a.email ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground/80">{a.role}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {new Date(a.created_at).toLocaleDateString()}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        // De-escalation without a confirm is a slip away from
                        // locking an admin out mid-shift.
                        if (
                          !window.confirm(
                            `Revoke "${a.role}" from ${a.email ?? a.profile?.display_name ?? a.user_id.slice(0, 8)}? They lose those privileges immediately.`,
                          )
                        ) {
                          return;
                        }
                        revokeMut.mutate({ user_id: a.user_id, role: a.role });
                      }}
                      className="border-rose-900/40 bg-card text-rose-200 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Revoke
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!admins.data?.length && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                    No admins yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}

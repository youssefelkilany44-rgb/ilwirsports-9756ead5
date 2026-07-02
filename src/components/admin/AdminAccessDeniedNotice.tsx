import { ShieldAlert } from "lucide-react";

/**
 * Rendered when a server-side admin-truth read rejects a signed-in but
 * non-admin caller. Proves the server enforced the check — the UI does not
 * fall back to silent empty state.
 */
export function AdminAccessDeniedNotice({
  surface,
  error,
}: {
  surface: string;
  error: unknown;
}) {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  const denied = /admin access required|forbidden|not authoriz/i.test(msg);
  if (!denied) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/[0.06] p-4 text-sm text-rose-100"
    >
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
      <div>
        <p className="font-semibold">Access denied — admin role required</p>
        <p className="mt-1 text-[12px] text-rose-100/80">
          The server refused this read for <b>{surface}</b>. Your account is
          signed in but does not have the <code>admin</code> role in{" "}
          <code>user_roles</code>. Ask an existing admin to grant it, then
          reload.
        </p>
        <p className="mt-1 text-[10px] font-mono text-rose-200/60">{msg}</p>
      </div>
    </div>
  );
}

export function isAdminDenied(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /admin access required|forbidden|not authoriz/i.test(msg);
}

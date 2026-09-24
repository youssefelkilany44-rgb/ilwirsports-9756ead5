/**
 * invite-export — turn the host's invite list into a CSV (always) or a
 * print-to-PDF report (opens a new window the user can save as PDF).
 *
 * No external deps: CSV is RFC-4180-ish (quoted fields, CRLF lines) and the
 * "PDF" path uses the browser's built-in print dialog on a styled HTML
 * document, which every modern browser can save as PDF.
 */

export type ExportableInvite = {
  id: string;
  token?: string | null;
  invited_user_id?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  revoked_at?: string | null;
  last_used_at?: string | null;
  used_count?: number | null;
  creator?: { display_name?: string | null; username?: string | null } | null;
  revoker?: { display_name?: string | null; username?: string | null } | null;
  profiles?: { display_name?: string | null; username?: string | null } | null;
};

export type InviteStatus = "active" | "expired" | "revoked" | "used";

export function inviteStatusFor(i: ExportableInvite, now = Date.now()): InviteStatus {
  if (i.revoked_at) return "revoked";
  if (i.expires_at && new Date(i.expires_at).getTime() <= now) return "expired";
  if ((i.used_count ?? 0) > 0) return "used";
  return "active";
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtIso(ts?: string | null) {
  if (!ts) return "";
  try {
    return new Date(ts).toISOString();
  } catch {
    return String(ts);
  }
}

function profileName(p: ExportableInvite["creator"], fallback = "") {
  return p?.display_name ?? p?.username ?? fallback;
}

function escHtml(v: unknown): string {
  return String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

export function buildInvitesCsv(
  invites: ExportableInvite[],
  ctx: { sessionTitle?: string | null } = {},
): string {
  const header = [
    "invite_id",
    "kind",
    "token",
    "invited_user",
    "status",
    "used_count",
    "created_at",
    "created_by",
    "last_used_at",
    "expires_at",
    "revoked_at",
    "revoked_by",
  ];
  const rows = invites.map((i) => {
    const kind = i.token ? "link" : "user";
    return [
      i.id,
      kind,
      i.token ?? "",
      profileName(i.profiles, i.invited_user_id ?? ""),
      inviteStatusFor(i),
      i.used_count ?? 0,
      fmtIso(i.created_at),
      profileName(i.creator),
      fmtIso(i.last_used_at),
      fmtIso(i.expires_at),
      fmtIso(i.revoked_at),
      profileName(i.revoker),
    ];
  });
  const lines = [
    `# ILWIR Invite Audit Export${ctx.sessionTitle ? ` — ${ctx.sessionTitle}` : ""}`,
    `# Generated ${new Date().toISOString()}`,
    header.map(csvCell).join(","),
    ...rows.map((r) => r.map(csvCell).join(",")),
  ];
  return lines.join("\r\n");
}

export function downloadCsv(filename: string, csv: string) {
  if (typeof window === "undefined") return;
  // Prepend UTF-8 BOM so Excel opens it correctly.
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Open a printable report (browser print → "Save as PDF"). */
export function openInvitesPdf(
  invites: ExportableInvite[],
  ctx: { sessionTitle?: string | null } = {},
) {
  if (typeof window === "undefined") return;
  const title = `ILWIR Invite Audit${ctx.sessionTitle ? ` — ${ctx.sessionTitle}` : ""}`;
  const fmt = (ts?: string | null) => (ts ? new Date(ts).toLocaleString() : "—");
  const rows = invites
    .map((i) => {
      const status = inviteStatusFor(i);
      return `<tr>
        <td>${i.token ? "Link" : "User"}</td>
        <td><code>${escHtml((i.token ?? i.id).slice(0, 14))}…</code></td>
        <td>${escHtml(profileName(i.profiles, "—"))}</td>
        <td><span class="b b-${escHtml(status)}">${escHtml(status)}</span></td>
        <td style="text-align:right">${i.used_count ?? 0}</td>
        <td>${fmt(i.created_at)}</td>
        <td>${fmt(i.last_used_at)}</td>
        <td>${fmt(i.expires_at)}</td>
        <td>${escHtml(profileName(i.creator, "—"))}</td>
      </tr>`;
    })
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<title>${escHtml(title)}</title>
<style>
  body { font: 12px -apple-system, system-ui, sans-serif; color: #111; padding: 24px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .muted { color: #666; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #eee; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f6f6f6; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
  .b { display:inline-block; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
  .b-active  { background:#dcfce7; color:#065f46; }
  .b-used    { background:#fef3c7; color:#92400e; }
  .b-expired { background:#fde68a; color:#78350f; }
  .b-revoked { background:#fee2e2; color:#991b1b; }
  @media print { @page { margin: 16mm; } button { display:none; } }
</style></head><body>
<h1>${escHtml(title)}</h1>
<p class="muted">Generated ${new Date().toLocaleString()} · ${invites.length} invite${invites.length === 1 ? "" : "s"}</p>
<button onclick="window.print()" style="margin-bottom:12px;padding:6px 12px;">Print / Save as PDF</button>
<table>
  <thead><tr>
    <th>Kind</th><th>Token / ID</th><th>Invited</th><th>Status</th>
    <th>Uses</th><th>Created</th><th>Last used</th><th>Expires</th><th>Created by</th>
  </tr></thead>
  <tbody>${rows || `<tr><td colspan="9" style="text-align:center;color:#888;padding:24px;">No invites</td></tr>`}</tbody>
</table>
<script>setTimeout(()=>window.print(), 400);</script>
</body></html>`;
  const w = window.open("", "_blank", "noopener,noreferrer,width=900,height=700");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

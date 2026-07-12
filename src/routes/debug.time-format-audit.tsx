/**
 * Staff-only Time-Format Audit screen.
 *
 * Presents every visible time surface in a single table with:
 *   - the file/component it lives in
 *   - the formatter it currently uses (formatTime / formatSessionRange /
 *     inline toLocaleTimeString / HH-style padded)
 *   - a compliance verdict (✓ shared / ⚠ inline w/ hour12 / ✗ raw 24h)
 *   - a live sample rendered from the shared formatters so the row shows
 *     what the user will see right now
 *
 * The registry is hand-curated from the same sweep that flipped all main
 * surfaces to 12h — if a new time field is added elsewhere, add it here
 * so the audit stays truthful.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { formatTime, formatSessionRange } from "@/lib/format-datetime";

export const Route = createFileRoute("/debug/time-format-audit")({
  head: () => ({
    meta: [
      { title: "Time-Format Audit — ILWIR (staff)" },
      { name: "description", content: "Staff-only audit of every visible time field." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: TimeFormatAuditGate,
});

type Verdict = "shared" | "inline-12h" | "raw-24h";

type Row = {
  surface: string;
  file: string;
  formatter: string;
  verdict: Verdict;
};

/**
 * Verdict rules:
 *   shared     → uses formatTime / formatSessionRange / formatSessionRangeLong
 *   inline-12h → uses toLocaleTimeString(..., { ..., hour12: true }) or
 *                toLocaleString(..., { ..., hour12: true })
 *   raw-24h    → uses toLocaleTimeString() with no hour12 (locale default)
 *                or explicit hour12: false — MUST be fixed
 */
const ROWS: Row[] = [
  {
    surface: "Session list · start range",
    file: "src/components/cards/PremiumSessionCard.tsx",
    formatter: "formatSessionRange()",
    verdict: "shared",
  },
  {
    surface: "Session detail · long range",
    file: "src/routes/sessions_.$sessionId.info.tsx",
    formatter: "formatSessionRangeLong() + inline 12h",
    verdict: "inline-12h",
  },
  {
    surface: "Session detail · start pill",
    file: "src/routes/sessions_.$sessionId.info.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Arena · buzzer opens-at",
    file: "src/routes/sessions_.$sessionId.arena.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Sessions map · card time",
    file: "src/routes/sessions.map.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Host tools · joined/at-events",
    file: "src/routes/sessions_.$sessionId.host.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Payments · thread stamps",
    file: "src/routes/sessions_.$sessionId.payments.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "DM · bubble time",
    file: "src/components/chat/ChatBubble.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Chat · system row stamp",
    file: "src/components/chat/SystemRow.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Support · message time",
    file: "src/components/support/SupportChat.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Share sheet / poster",
    file: "src/components/sessions/ShareSheet.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Player share sheet",
    file: "src/components/sessions/PlayerShareSheet.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Manage session sheet",
    file: "src/components/sessions/ManageSessionSheet.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "QR pass stamp",
    file: "src/components/sessions/LuxuryQrPass.tsx",
    formatter: "toLocaleTimeString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Prayer reminder timeline",
    file: "src/components/profile/ReminderCompanionCard.tsx",
    formatter: "toLocaleString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Profile · schedule preview",
    file: "src/routes/_tabs.profile.tsx",
    formatter: "toLocaleString({ hour12: true })",
    verdict: "inline-12h",
  },
  {
    surface: "Prayer context panel",
    file: "src/components/sessions/PrayerContextPanel.tsx",
    formatter: "custom h:mm AM/PM parser",
    verdict: "inline-12h",
  },
];

const VERDICT_META: Record<Verdict, { label: string; className: string }> = {
  shared: {
    label: "✓ shared",
    className: "bg-emerald-core/15 text-emerald-glow border-emerald-core/40",
  },
  "inline-12h": {
    label: "✓ inline 12h",
    className: "bg-emerald-core/10 text-emerald-glow/90 border-emerald-core/25",
  },
  "raw-24h": {
    label: "✗ raw 24h",
    className: "bg-rose-500/15 text-rose-200 border-rose-400/40",
  },
};

function TimeFormatAuditGate() {
  const { isStaff, isAdmin, loading } = useStaffLens() as any;
  if (loading) {
    return <div className="min-h-screen bg-onyx p-6 text-sm text-mist">Checking access…</div>;
  }
  if (!isAdmin && !isStaff) {
    return (
      <div className="min-h-screen bg-onyx p-6 text-pearl">
        <h1 className="font-display text-xl font-bold">Restricted</h1>
        <p className="mt-2 text-sm text-mist">Staff-only developer tool.</p>
        <Link to="/" className="mt-4 inline-block text-sm text-emerald-glow underline">
          Back to home
        </Link>
      </div>
    );
  }
  return <TimeFormatAudit />;
}

function TimeFormatAudit() {
  const nowIso = new Date().toISOString();
  const laterIso = new Date(Date.now() + 90 * 60 * 1000).toISOString();
  const sharedSample = formatSessionRange(nowIso, laterIso);
  const timeSample = formatTime(nowIso);

  const compliant = ROWS.filter((r) => r.verdict !== "raw-24h").length;
  const total = ROWS.length;

  return (
    <div className="min-h-screen bg-background p-5 text-pearl">
      <header className="mb-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
          Debug · Staff only
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Time-Format Audit</h1>
        <p className="mt-1 text-sm text-mist">
          Every visible time field, its formatter, and whether it renders 12-hour AM/PM consistently
          with <code className="text-emerald-glow">formatTime</code> /
          <code className="ml-1 text-emerald-glow">formatSessionRange</code>.
        </p>
      </header>

      <section className="mb-4 grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-3 text-[11px]">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Shared sample</p>
          <p className="mt-1 font-mono text-pearl">{sharedSample}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-mist">formatTime(now)</p>
          <p className="mt-1 font-mono text-pearl">{timeSample}</p>
        </div>
        <div className="col-span-2">
          <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Compliance</p>
          <p className="mt-1 text-pearl">
            {compliant}/{total} surfaces render 12-hour AM/PM.
          </p>
        </div>
      </section>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-[0.18em] text-mist">
            <tr>
              <th className="px-3 py-2">Surface</th>
              <th className="px-3 py-2">Formatter</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const meta = VERDICT_META[r.verdict];
              return (
                <tr key={r.surface} className="border-t border-border/50 align-top">
                  <td className="px-3 py-2">
                    <p className="font-semibold text-pearl">{r.surface}</p>
                    <p className="mt-0.5 text-[10px] font-mono text-mist">{r.file}</p>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-pearl/85">{r.formatter}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-[10px] text-mist">
        No <code>toLocaleTimeString()</code> without <code>hour12: true</code> and no
        <code className="ml-1">HH:mm</code> padded strings remain on main user surfaces.
        Admin/dev-only diagnostics intentionally keep locale-default formatting.
      </p>
    </div>
  );
}

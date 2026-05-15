/**
 * Compact timeline of lifecycle events for a single session invite.
 * Renders: created → last used → expired/revoked, with timestamps and
 * the host who created or revoked the link.
 */
import { Sparkles, UserCheck, Clock4, Ban, AlertTriangle } from "lucide-react";

type Profile = {
  display_name?: string | null;
  username?: string | null;
} | null;

type InviteLike = {
  created_at?: string | null;
  created_by?: string | null;
  creator?: Profile;
  revoker?: Profile;
  revoked_at?: string | null;
  expires_at?: string | null;
  last_used_at?: string | null;
  used_count?: number | null;
  token?: string | null;
};

function fmt(ts?: string | null) {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return ts;
  }
}

function profileName(p: Profile, fallback = "Host") {
  return p?.display_name ?? p?.username ?? fallback;
}

type Row = {
  icon: typeof Sparkles;
  label: string;
  detail?: string | null;
  ts?: string | null;
  tone: "emerald" | "gold" | "rose" | "mist";
};

export function InviteActivityFeed({
  invite,
  now,
}: {
  invite: InviteLike;
  now: number;
}) {
  const expMs = invite.expires_at ? new Date(invite.expires_at).getTime() - now : null;
  const isExpired = expMs != null && expMs <= 0 && !invite.revoked_at;

  const rows: Row[] = [
    {
      icon: Sparkles,
      label: "Created",
      detail: invite.creator ? `by ${profileName(invite.creator)}` : null,
      ts: invite.created_at ?? null,
      tone: "emerald",
    },
  ];

  if (invite.last_used_at) {
    rows.push({
      icon: UserCheck,
      label: `Last used (${invite.used_count ?? 0} total)`,
      ts: invite.last_used_at,
      tone: "gold",
    });
  } else {
    rows.push({
      icon: Clock4,
      label: "Not yet used",
      detail: "Waiting for first redemption",
      tone: "mist",
    });
  }

  if (invite.revoked_at) {
    rows.push({
      icon: Ban,
      label: "Revoked",
      detail: invite.revoker ? `by ${profileName(invite.revoker)}` : null,
      ts: invite.revoked_at,
      tone: "rose",
    });
  } else if (isExpired) {
    rows.push({
      icon: AlertTriangle,
      label: "Expired",
      detail: "Automatic — past validity window",
      ts: invite.expires_at,
      tone: "rose",
    });
  } else if (invite.expires_at) {
    rows.push({
      icon: Clock4,
      label: "Expires",
      ts: invite.expires_at,
      tone: "gold",
    });
  }

  const toneCls = {
    emerald: "border-emerald-core/30 text-emerald-glow bg-emerald-core/8",
    gold: "border-gold/30 text-gold bg-gold/8",
    rose: "border-rose-400/30 text-rose-300 bg-rose-400/8",
    mist: "border-border text-mist bg-card",
  } as const;

  return (
    <ol
      aria-label="Invite activity"
      className="mt-3 space-y-1.5 rounded-xl border border-border/60 bg-black/20 p-2"
    >
      {rows.map((r, i) => {
        const Icon = r.icon;
        return (
          <li
            key={i}
            className="flex items-start gap-2 text-[10px] leading-snug"
          >
            <span
              className={`mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-md border ${toneCls[r.tone]}`}
            >
              <Icon className="h-2.5 w-2.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold uppercase tracking-[0.14em] text-pearl">
                {r.label}
              </p>
              <p className="truncate text-mist">
                {fmt(r.ts)}
                {r.detail ? ` · ${r.detail}` : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Spec 017 FR-017-70 — editable session URL (host / admin).
 *
 * The host can rename the share link at any time, e.g.
 *   ilwirsports.app/join/seri-riana-futsal-9-00pm-to-11-00pm
 * Every previous link keeps working forever (DB trigger archives it into
 * session_slug_aliases), so people who already got the old link on WhatsApp
 * land on the same session. Nobody leaves; nothing is recreated.
 */
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Link2, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { claimSessionSlug } from "@/lib/slug.functions";
import { sessionSlugify, validateSessionSlugStrict, slugErrorMessage, SESSION_SLUG_MAX } from "@/lib/slug";
import { suggestSessionSlug } from "@/lib/session-slug-suggest";

const ORIGIN = "https://ilwirsports.app";

export function SessionLinkEditor({
  sessionId,
  currentSlug,
  title,
  startAt,
  endAt,
}: {
  sessionId: string;
  currentSlug: string | null;
  title: string;
  startAt: string | null;
  endAt: string | null;
}) {
  const qc = useQueryClient();
  const claim = useServerFn(claimSessionSlug);
  const [value, setValue] = useState(currentSlug ?? "");
  const [saving, setSaving] = useState(false);
  const [live, setLive] = useState(currentSlug);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setValue(currentSlug ?? "");
    setLive(currentSlug);
  }, [currentSlug]);

  const suggestion = useMemo(() => suggestSessionSlug(title, startAt, endAt), [title, startAt, endAt]);
  const clean = sessionSlugify(value).slice(0, SESSION_SLUG_MAX);
  const v = clean ? validateSessionSlugStrict(clean) : null;
  const err = v && !v.ok ? slugErrorMessage(v.error) : null;
  const dirty = clean !== (live ?? "");

  async function save() {
    if (!clean || err || !dirty) return;
    setSaving(true);
    try {
      const r: any = await claim({ data: { sessionId, desiredSlug: clean } });
      if (!r?.ok) {
        toast.error(
          r?.error === "taken"
            ? "That link is already used by another session."
            : r?.error === "reserved"
              ? "That word is reserved. Try another link."
              : r?.error === "forbidden"
                ? "Only the host can change this link."
                : "Couldn't update the link. Please try again.",
        );
        return;
      }
      setLive(r.slug);
      setValue(r.slug);
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      toast.success("Link updated", {
        description: r.previousSlug
          ? `The old link …/${r.previousSlug} still opens this session.`
          : `ilwirsports.app/join/${r.slug}`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    if (!live) return;
    try {
      await navigator.clipboard.writeText(`${ORIGIN}/join/${live}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard optional */
    }
  }

  return (
    <div
      className="rounded-2xl border border-gold/25 bg-[linear-gradient(180deg,rgba(212,168,87,0.08),transparent)] p-4"
      data-testid="session-link-editor"
    >
      <div className="flex items-center gap-2">
        <Link2 className="h-4 w-4 text-gold" />
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-gold">Session link</p>
      </div>
      <p className="mt-1 text-xs text-mist">
        Rename the link anytime — every old link keeps opening this session, so nobody gets lost.
      </p>

      <div className="mt-3 flex items-stretch overflow-hidden rounded-xl border border-white/12 bg-black/40 focus-within:border-gold/60">
        <span className="hidden shrink-0 items-center pl-3 text-xs text-mist sm:flex">ilwirsports.app/join/</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save();
            }
          }}
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={SESSION_SLUG_MAX + 8}
          aria-label="Session link"
          aria-invalid={err ? true : undefined}
          className="h-11 min-w-0 flex-1 bg-transparent px-3 font-mono text-sm text-pearl outline-none sm:pl-1"
          data-testid="session-link-input"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || !!err || saving || !clean}
          className="tap-44 shrink-0 bg-gold px-4 text-xs font-bold uppercase tracking-[0.18em] text-obsidian disabled:opacity-40"
          data-testid="session-link-save"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
        </button>
      </div>
      <p className="mt-1.5 min-h-[1rem] text-[11px]" aria-live="polite">
        {err ? (
          <span className="text-rose-300">{err}</span>
        ) : dirty && clean ? (
          <span className="text-mist">
            New link: <span className="font-mono text-pearl">ilwirsports.app/join/{clean}</span>
          </span>
        ) : null}
      </p>

      <div className="mt-2 flex flex-wrap gap-2">
        {suggestion && suggestion !== clean && (
          <button
            type="button"
            onClick={() => setValue(suggestion)}
            className="tap-44 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-glow"
            data-testid="session-link-suggest"
          >
            <Sparkles className="h-3.5 w-3.5" /> Use “{suggestion}”
          </button>
        )}
        {live && (
          <button
            type="button"
            onClick={() => void copy()}
            className="tap-44 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-pearl"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-glow" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        )}
      </div>
    </div>
  );
}

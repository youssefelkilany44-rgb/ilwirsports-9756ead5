/**
 * Host "Notify participants" bottom sheet.
 *
 * Lists the 16 ILWIR host templates grouped by category. Tap one to expand
 * a preview (with var inputs if the template needs them), then send via
 * `sendHostTemplate`. Per-session caps are enforced server-side; UI surfaces
 * the cap error inline.
 */
import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Send, ChevronRight, Loader2 } from "lucide-react";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import {
  HOST_TEMPLATES,
  interpolateTemplate,
  type HostTemplate,
} from "@/lib/host-templates";
import { sendHostTemplate } from "@/lib/host-templates.functions";

const CATEGORY_LABEL: Record<HostTemplate["category"], string> = {
  timing: "Timing",
  logistics: "Logistics",
  weather: "Weather",
  engagement: "Engagement",
  wrap: "Wrap up",
};

type Props = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  sessionTitle: string;
};

export function NotifyParticipantsSheet({
  open,
  onClose,
  sessionId,
  sessionTitle,
}: Props) {
  const [picked, setPicked] = useState<HostTemplate | null>(null);
  const [vars, setVars] = useState<Record<string, string>>({});
  const sendFn = useServerFn(sendHostTemplate);

  const groups = useMemo(() => {
    const out = new Map<HostTemplate["category"], HostTemplate[]>();
    for (const t of HOST_TEMPLATES) {
      const arr = out.get(t.category) ?? [];
      arr.push(t);
      out.set(t.category, arr);
    }
    return Array.from(out.entries());
  }, []);

  const preview = picked
    ? interpolateTemplate(picked, sessionTitle, vars)
    : null;

  const send = useMutation({
    mutationFn: async () => {
      if (!picked) throw new Error("Pick a template first");
      const needsVars = picked.vars.filter((v) => !vars[v]?.trim());
      if (needsVars.length > 0) {
        throw new Error(`Fill in: ${needsVars.join(", ")}`);
      }
      return sendFn({
        data: {
          sessionId,
          templateKey: picked.key,
          vars: Object.keys(vars).length > 0 ? vars : undefined,
        },
      });
    },
    onSuccess: (res) => {
      toast.success(
        `Sent to ${res.sent} ${res.sent === 1 ? "person" : "people"}` +
          (res.skipped ? ` · ${res.skipped} quiet` : ""),
      );
      reset();
      onClose();
    },
    onError: (e: unknown) => {
      const msg = e instanceof Error ? e.message : "Couldn't send push";
      toast.error(msg);
    },
  });

  function reset() {
    setPicked(null);
    setVars({});
  }

  function close() {
    reset();
    onClose();
  }

  return (
    <PremiumSheet
      open={open}
      onClose={close}
      eyebrow={<><Send className="h-3 w-3" /> Host pushes</>}
      title={picked ? "Preview & send" : "Notify participants"}
      tone="gold"
    >
      {!picked ? (
        <div className="space-y-5">
          <p className="text-xs text-mist">
            Pick a template. Max 4 per session · 10-min cooldown between sends.
          </p>
          {groups.map(([cat, items]) => (
            <div key={cat}>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                {CATEGORY_LABEL[cat]}
              </p>
              <div className="grid gap-2">
                {items.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setPicked(t)}
                    className="group flex items-center gap-3 rounded-2xl border border-border bg-card/60 px-3.5 py-2.5 text-start transition hover:border-[var(--border-active-gold)] hover:bg-card"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-onyx text-base">
                      {t.emoji}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-sm font-semibold text-pearl">
                        {t.label}
                      </span>
                      <span className="block truncate text-[11px] text-mist">
                        {t.body}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-mist transition group-hover:text-gold" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          <button
            onClick={() => {
              setPicked(null);
              setVars({});
            }}
            className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:text-pearl"
          >
            ← Pick another
          </button>

          {picked.vars.length > 0 && (
            <div className="space-y-2">
              {picked.vars.map((v) => (
                <label key={v} className="block">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                    {v}
                  </span>
                  <input
                    autoFocus
                    value={vars[v] ?? ""}
                    onChange={(e) =>
                      setVars((prev) => ({ ...prev, [v]: e.target.value }))
                    }
                    maxLength={120}
                    placeholder={`Enter ${v}…`}
                    className="w-full rounded-xl border border-border bg-card/60 px-3 py-2 text-sm text-pearl outline-none focus:border-[var(--border-active-gold)]"
                  />
                </label>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4">
            <p className="font-display text-sm font-bold text-pearl">
              {preview?.title}
            </p>
            <p className="mt-1 text-xs text-mist">{preview?.body}</p>
          </div>

          <PremiumButton
            variant="gold"
            className="w-full"
            disabled={send.isPending}
            onClick={() => send.mutate()}
          >
            {send.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Sending…
              </>
            ) : (
              <>
                <Send className="h-4 w-4" /> Send to everyone
              </>
            )}
          </PremiumButton>
        </div>
      )}
    </PremiumSheet>
  );
}

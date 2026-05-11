import { Calendar, Copy, Share2 } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { buildIcs, downloadIcs } from "@/lib/ics";
import { tap, transitions } from "@/lib/motion";

const tile =
  "flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 text-[11px] font-semibold uppercase tracking-[0.18em] shadow-depth-1 transition-[border-color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-spring)]";

export function ShareSheet({
  session,
}: {
  session: {
    id: string;
    title: string;
    description?: string | null;
    venue_address?: string | null;
    venue_name?: string | null;
    start_at: string;
    end_at?: string | null;
  };
}) {
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/sessions/${session.id}`
      : `/sessions/${session.id}`;
  const msg = `${session.title} — ${new Date(session.start_at).toLocaleString()}\n${url}`;

  return (
    <div className="grid grid-cols-3 gap-2">
      <motion.button
        whileTap={tap}
        transition={transitions.spring}
        onClick={() => {
          navigator.clipboard.writeText(url);
          toast.success("Link copied");
        }}
        className={`${tile} text-mist hover:text-pearl hover:border-[var(--hairline-strong)]`}
      >
        <Copy className="h-4 w-4" /> Copy
      </motion.button>
      <motion.a
        whileTap={tap}
        transition={transitions.spring}
        href={`https://wa.me/?text=${encodeURIComponent(msg)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${tile} text-emerald-glow hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm`}
      >
        <Share2 className="h-4 w-4" /> WhatsApp
      </motion.a>
      <motion.button
        whileTap={tap}
        transition={transitions.spring}
        onClick={() => {
          const ics = buildIcs({
            uid: session.id,
            title: session.title,
            description: session.description,
            location: session.venue_address ?? session.venue_name ?? null,
            start: new Date(session.start_at),
            end: session.end_at ? new Date(session.end_at) : null,
            url,
          });
          downloadIcs(`${session.title.replace(/\W+/g, "-").toLowerCase()}.ics`, ics);
        }}
        className={`${tile} text-gold hover:border-[var(--border-active-gold)] hover:glow-gold-sm`}
      >
        <Calendar className="h-4 w-4" /> Calendar
      </motion.button>
    </div>
  );
}

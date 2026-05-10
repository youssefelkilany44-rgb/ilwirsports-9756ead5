import { Calendar, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { buildIcs, downloadIcs } from "@/lib/ics";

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
      <button
        onClick={() => {
          navigator.clipboard.writeText(url);
          toast.success("Link copied");
        }}
        className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist hover:text-pearl"
      >
        <Copy className="h-4 w-4" /> Copy
      </button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(msg)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
      >
        <Share2 className="h-4 w-4" /> WhatsApp
      </a>
      <button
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
        className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold"
      >
        <Calendar className="h-4 w-4" /> Calendar
      </button>
    </div>
  );
}

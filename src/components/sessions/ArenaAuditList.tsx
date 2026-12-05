/**
 * In-arena audit list — shows host edit/reopen system notes for the current
 * session in the same visual language as <SystemRow />. Filters to entries
 * whose body matches /edited|reopened/ (the two host-only audit events
 * emitted by editGameRecord and reopenGame).
 *
 * No motion: matches SystemRow's "instant render" guarantee for users with
 * prefers-reduced-motion.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { SystemRow } from "@/components/chat/SystemRow";

type Entry = { id: string; body: string | null; created_at: string };

export function ArenaAuditList({ sessionId }: { sessionId: string }) {
  const { t: tx } = useI18n();
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const { data } = await supabase
        .from("session_chat_messages")
        .select("id,body,created_at,kind")
        .eq("session_id", sessionId)
        .eq("kind", "system")
        .or("body.ilike.%edited%,body.ilike.%reopened%")
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      setRows((data ?? []) as Entry[]);
      setLoading(false);
    }
    void load();
    // Live updates as host edits/reopens land.
    const ch = supabase
      .channel(`arena-audit:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "session_chat_messages",
          filter: `session_id=eq.${sessionId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(ch);
      } catch {
        /* */
      }
    };
  }, [sessionId]);

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-[0.28em] text-white/60">
        Host audit
      </p>
      {loading ? (
        <p className="text-center text-[11px] text-white/50">{tx("sar.audit.loading")}</p>
      ) : rows.length === 0 ? (
        <p className="text-center text-[11px] text-white/50">{tx("sar.audit.empty")}</p>
      ) : (
        <div className="max-h-[40vh] overflow-y-auto">
          {rows.map((r) => (
            <SystemRow key={r.id} body={r.body} createdAt={r.created_at} />
          ))}
        </div>
      )}
    </div>
  );
}

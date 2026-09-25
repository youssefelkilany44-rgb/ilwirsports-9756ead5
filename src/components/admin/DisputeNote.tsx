import { AlertTriangle } from "lucide-react";

/**
 * Dispute-note display for the competitions hub. The note arrives normalized
 * (object or null) from getMatchExceptionsHub — this component only decides
 * presentation: the quoted gold box for a real note, muted fallback otherwise.
 */
export function DisputeNote({
  note,
  variant,
}: {
  note: string | null | undefined;
  variant: "list" | "detail";
}) {
  if (variant === "detail") {
    if (!note) return null;
    return (
      <div className="flex items-start gap-2 rounded-xl border border-gold/30 bg-gold/8 p-3 text-[12px] text-gold">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
        <span>{note}</span>
      </div>
    );
  }
  return (
    <span className="block truncate text-[11px] text-mist">{note ?? "No note attached."}</span>
  );
}

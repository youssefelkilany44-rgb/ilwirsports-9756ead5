import { Check, Clock, Send, X } from "lucide-react";

type Status = "none" | "pending" | "approved" | "rejected" | "cancelled";

/**
 * Compact 3-dot timeline that mirrors the access-request lifecycle:
 *   Requested → Pending → Approved / Declined.
 * Used on the join screen and in the My Sessions list.
 */
export function AccessTimeline({
  status,
  className = "",
}: {
  status: Status;
  className?: string;
}) {
  const requestSent = status !== "none";
  const decided = status === "approved" || status === "rejected";
  const finalLabel =
    status === "approved"
      ? "Approved"
      : status === "rejected"
        ? "Declined"
        : status === "cancelled"
          ? "Withdrawn"
          : "Decision";
  const finalTone =
    status === "approved"
      ? "text-emerald-glow"
      : status === "rejected" || status === "cancelled"
        ? "text-destructive"
        : "text-mist";
  const finalIcon =
    status === "approved" ? (
      <Check className="h-2.5 w-2.5" />
    ) : status === "rejected" || status === "cancelled" ? (
      <X className="h-2.5 w-2.5" />
    ) : null;

  return (
    <ol
      data-testid="access-timeline"
      className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] ${className}`}
      aria-label="Access request status"
    >
      <Step
        label="Requested"
        active={requestSent}
        icon={<Send className="h-2.5 w-2.5" />}
        tone={requestSent ? "text-emerald-glow" : "text-mist"}
      />
      <Bar active={requestSent} />
      <Step
        label={status === "cancelled" ? "Withdrawn" : "Pending"}
        active={status === "pending" || decided}
        icon={
          status === "cancelled" ? (
            <X className="h-2.5 w-2.5" />
          ) : (
            <Clock className="h-2.5 w-2.5" />
          )
        }
        tone={
          status === "pending"
            ? "text-gold"
            : decided
              ? "text-emerald-glow"
              : status === "cancelled"
                ? "text-destructive"
                : "text-mist"
        }
      />
      <Bar active={decided} />
      <Step label={finalLabel} active={decided} icon={finalIcon} tone={finalTone} />
    </ol>
  );
}

function Step({
  label,
  active,
  icon,
  tone,
}: {
  label: string;
  active: boolean;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <li className="flex items-center gap-1">
      <span
        className={`grid h-4 w-4 place-items-center rounded-full border ${
          active
            ? "border-current bg-current/10"
            : "border-border bg-card text-mist"
        } ${tone}`}
      >
        {icon}
      </span>
      <span className={active ? tone : "text-mist"}>{label}</span>
    </li>
  );
}

function Bar({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={`h-px w-3 ${active ? "bg-emerald-glow/60" : "bg-border"}`}
    />
  );
}

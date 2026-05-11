import { Globe2, Lock, Shield, Link2 } from "lucide-react";

const META: Record<string, { icon: any; label: string; cls: string }> = {
  public: {
    icon: Globe2,
    label: "Public",
    cls: "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow",
  },
  club: {
    icon: Shield,
    label: "Club only",
    cls: "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow",
  },
  private: {
    icon: Lock,
    label: "Invite only",
    cls: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  },
  unlisted: {
    icon: Link2,
    label: "Unlisted",
    cls: "border-violet-400/30 bg-violet-400/10 text-violet-300",
  },
};

export function PrivacyBadge({ visibility }: { visibility?: string | null }) {
  const m = META[visibility ?? "public"] ?? META.public;
  const Icon = m.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] ${m.cls}`}
    >
      <Icon className="h-3 w-3" /> {m.label}
    </span>
  );
}

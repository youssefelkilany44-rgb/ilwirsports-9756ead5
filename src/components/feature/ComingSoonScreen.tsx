import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { Wrench, ArrowLeft } from "lucide-react";
import type { FeatureFlag } from "@/lib/feature-flags";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const COPY: Record<
  "coming_soon" | "maintenance",
  { eyebrow: string; defaultTitle: string; defaultMessage: string; Icon: typeof DiamondIcon }
> = {
  coming_soon: {
    eyebrow: "Coming Soon",
    defaultTitle: "Something special is on the way",
    defaultMessage: "We're crafting this experience with care. Please check back shortly.",
    Icon: DiamondIcon,
  },
  maintenance: {
    eyebrow: "Under Maintenance",
    defaultTitle: "Polishing the experience",
    defaultMessage: "This area is briefly offline for tuning. We'll be back very soon.",
    Icon: Wrench,
  },
};

export function ComingSoonScreen({ flag }: { flag: FeatureFlag }) {
  const c = COPY[flag.status];
  const Icon = c.Icon;
  const title = flag.title?.trim() || c.defaultTitle;
  const message = flag.message?.trim() || c.defaultMessage;

  return (
    <div className="relative isolate flex min-h-[calc(100dvh-var(--bottom-nav-h)-3rem)] items-center justify-center overflow-hidden px-6 py-16">
      {/* Ambient backdrop */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/3 h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_center,color-mix(in_oklab,var(--tab-accent)_28%,transparent),transparent_70%)] blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent,color-mix(in_oklab,var(--background)_85%,transparent))]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md text-center"
      >
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto mb-8 grid h-20 w-20 place-items-center rounded-3xl border border-border/60 bg-gradient-to-br from-[var(--tab-accent)]/30 to-[var(--tab-accent-glow)]/10 shadow-[0_20px_60px_-20px_color-mix(in_oklab,var(--tab-accent)_40%,transparent)] backdrop-blur-xl"
        >
          <motion.div
            animate={{ rotate: [0, 6, -6, 0] }}
            transition={{ duration: 6, repeat: 0, ease: "easeInOut" }}
          >
            <Icon className="h-9 w-9 text-pearl" strokeWidth={1.6} />
          </motion.div>
        </motion.div>

        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.32em] text-mist/70">
          {c.eyebrow}
        </p>
        <h1 className="font-display text-3xl font-bold leading-tight text-pearl">{title}</h1>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-mist">{message}</p>

        <div className="mt-10 flex items-center justify-center">
          <Link
            to="/"
            className="group inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/60 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-pearl backdrop-blur-xl transition-colors hover:bg-card"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
            Back to Home
          </Link>
        </div>

        {/* Subtle live dot */}
        <div className="mt-8 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-mist/50">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--tab-accent)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--tab-accent)]" />
          </span>
          We'll notify you the moment it's live
        </div>
      </motion.div>
    </div>
  );
}

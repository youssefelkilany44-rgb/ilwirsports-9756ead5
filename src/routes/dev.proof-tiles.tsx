import { createFileRoute } from "@tanstack/react-router";
import { GlobalProofTiles } from "@/components/home/GlobalProofTiles";
import type { ProofMotionTokens } from "@/components/home/proof-tiles-motion";

/**
 * Dev / QA harness for <GlobalProofTiles />.
 *
 * Showcases the `subtle` and `premium` motionModes side-by-side, plus a
 * custom `motionTokens` override so designers can compare cascade timing
 * presets without booting Storybook. Not linked from the app.
 */
export const Route = createFileRoute("/dev/proof-tiles")({
  head: () => ({ meta: [{ title: "GlobalProofTiles motion harness" }] }),
  component: Harness,
});

const SNAPPY: Partial<ProofMotionTokens> = {
  stagger: 0.04,
  delayChildren: 0.02,
  itemDuration: 0.24,
};

const CINEMATIC: Partial<ProofMotionTokens> = {
  stagger: 0.22,
  delayChildren: 0.18,
  itemDuration: 0.72,
  dotDuration: 1.1,
  shimmerDuration: 1.6,
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="px-5 text-[11px] font-bold uppercase tracking-[0.2em] text-mist/70">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Harness() {
  return (
    <main className="min-h-dvh space-y-10 bg-background py-10">
      <header className="px-5">
        <h1 className="font-display text-2xl font-black text-pearl">
          GlobalProofTiles — motion harness
        </h1>
        <p className="mt-1 text-xs text-mist/70">
          Compare motionMode + motionTokens presets. Respect OS reduced-motion.
        </p>
      </header>

      <Section title="Premium (default)">
        <GlobalProofTiles sessions={1234} clubs={56} mvps={789} motionMode="premium" />
      </Section>

      <Section title="Subtle">
        <GlobalProofTiles sessions={1234} clubs={56} mvps={789} motionMode="subtle" />
      </Section>

      <Section title="Premium + snappy tokens override">
        <GlobalProofTiles
          sessions={1234}
          clubs={56}
          mvps={789}
          motionMode="premium"
          motionTokens={SNAPPY}
        />
      </Section>

      <Section title="Premium + cinematic tokens override">
        <GlobalProofTiles
          sessions={1234}
          clubs={56}
          mvps={789}
          motionMode="premium"
          motionTokens={CINEMATIC}
        />
      </Section>

      <Section title="Loading skeleton">
        <GlobalProofTiles sessions={undefined} clubs={undefined} mvps={undefined} />
      </Section>

      <Section title="Fallback (— values)">
        <GlobalProofTiles sessions={null} clubs={null} mvps={null} />
      </Section>
    </main>
  );
}

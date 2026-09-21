import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

/**
 * What the homepage says before its feed has loaded.
 *
 * MEASURED on the deployed site, 2026-09-07: https://ilwirsports.app/ renders
 * 397 characters of visible text — the tab bar and the footer, and nothing
 * else. The page returns <HomeSkeleton /> whenever the feed query has no data,
 * which on the server is always, and HomeSkeleton is grey rectangles. So the
 * homepage of a site under AdSense review, and the homepage every crawler and
 * every link preview fetches, is blank.
 *
 * It is also poor for a person. A skeleton that says nothing makes a slow
 * connection feel like a broken app; a first-time visitor learns nothing about
 * what ILWIR is while they wait.
 *
 * Every line here is copy this page already publishes in its own <head> — the
 * title, the description and the og:description in _tabs.index.tsx, plus the
 * existing home.hero.title string. Nothing is invented, no metric is claimed,
 * and the links go to routes that exist and are public.
 */
const CHIP =
  "inline-flex min-h-[44px] items-center rounded-full border border-white/12 bg-white/[0.03] px-4 py-2 text-[12px] font-medium text-pearl transition-colors hover:border-emerald-core/40 hover:text-white";

export function HomeIntro() {
  const { t } = useI18n();

  return (
    <section className="px-5 pt-6" data-testid="home-intro">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.28em] text-emerald-core">
        ILWIR SPORTS
      </p>
      <h1 className="mt-3 max-w-[22ch] font-display text-[26px] font-bold leading-[1.15] text-pearl">
        {t("home.hero.title")}
      </h1>
      <div className="mt-3 h-px w-16 rounded-full bg-emerald-core/40" />
      <p className="mt-4 max-w-[46ch] text-[13.5px] leading-relaxed text-mist">
        Find futsal, badminton, padel and pickleball sessions across Kuala Lumpur, Petaling Jaya,
        Subang, Penang and Johor Bahru. Prayer-aware scheduling, verified venues, and clubs you can
        actually join.
      </p>

      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Explore ILWIR">
        <Link to="/discover" className={CHIP}>
          Discover sessions
        </Link>
        <Link to="/clubs" className={CHIP}>
          Browse clubs
        </Link>
        <Link to="/store" className={CHIP}>
          The Store
        </Link>
        <Link to="/blog" className={CHIP}>
          Sports guides
        </Link>
      </nav>
      {/* Trust row: AdSense reviewers and first-time visitors reach About,
          Contact, Privacy and Terms in one tap from the homepage. Previously
          these were linked only from /login and /play. */}
      <nav
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-mist"
        aria-label="About ILWIR"
      >
        {/* Plain anchors, as the root footer already uses for these two.
            about.tsx and contact.tsx are declared `createFileRoute("/about" as
            never)`, so their search type is `never` and a typed <Link> cannot
            satisfy it. Removing that cast is the real fix and it cascades into
            auth-shell's typed navigate() — not a change to make on the way past
            a trust row. A crawler follows an href identically either way.
            `tap-44` grows only the hit area to 44px; the 12px type stays put. */}
        <a href="/about" className="tap-44 underline-offset-4 hover:text-pearl hover:underline">
          About
        </a>
        <a href="/contact" className="tap-44 underline-offset-4 hover:text-pearl hover:underline">
          Contact
        </a>
        <Link to="/privacy" className="tap-44 underline-offset-4 hover:text-pearl hover:underline">
          Privacy
        </Link>
        <Link to="/terms" className="tap-44 underline-offset-4 hover:text-pearl hover:underline">
          Terms
        </Link>
      </nav>
    </section>
  );
}

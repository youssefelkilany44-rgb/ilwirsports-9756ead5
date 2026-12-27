import pathlib
import sys


def patch(path, edits):
    p = pathlib.Path(path)
    text = p.read_text(encoding="utf-8")
    for i, (old, new) in enumerate(edits):
        count = text.count(old)
        if count != 1:
            print(f"FAILED {path} edit {i}: occurrences={count} old={old[:120]!r}")
            sys.exit(1)
        text = text.replace(old, new, 1)
    p.write_text(text, encoding="utf-8")
    print(f"patched {path} ({len(edits)} edits)")


# 1) register the deen-hub copy domain
patch(
    "src/lib/i18n-domain-resources.ts",
    [
        (
            'import { deenReaderCopy } from "@/lib/i18n/domains/deen-reader";',
            'import { deenReaderCopy } from "@/lib/i18n/domains/deen-reader";\nimport { deenHubCopy } from "@/lib/i18n/domains/deen-hub";',
        ),
        (
            "  deenReaderCopy,\n",
            "  deenReaderCopy,\n  deenHubCopy,\n",
        ),
        (
            "  ...deenReaderCopy.en,\n",
            "  ...deenReaderCopy.en,\n  ...deenHubCopy.en,\n",
        ),
    ],
)

# 2) DeenHubSections horizontal alignment
patch(
    "src/components/deen/DeenHub.tsx",
    [
        (
            '<div className="mt-5 space-y-5" data-testid="deen-hub-sections" data-mode={mode}>',
            '<div className="mx-5 mt-5 space-y-5" data-testid="deen-hub-sections" data-mode={mode}>',
        ),
    ],
)

# 3) public Deen view: three buttons at top + hub sections
patch(
    "src/components/deen/PublicDeenView.tsx",
    [
        (
            'import { BookOpen, Clock, Lock, Moon, Sparkles, Sun } from "lucide-react";',
            'import { BookOpen, Clock, Lock, Sparkles, Sun } from "lucide-react";\nimport { DeenHubNav, DeenHubSections } from "@/components/deen/DeenHub";',
        ),
        (
            """        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            to="/login"
            search={{ redirect: "/deen" }}
            className="tap-44 inline-flex min-h-11 items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-black hover:bg-gold/90"
          >
            <Moon className="h-4 w-4" aria-hidden /> {t("deen.public.cta")}
          </Link>
          <a
            href="#deen-public-adhkar"
            className="tap-44 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:border-emerald-400/50"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-ink" aria-hidden /> Morning &amp; Evening Adhkar
          </a>
          <Link
            to="/blog/match-day-prayer-scheduling"
            className="tap-44 inline-flex min-h-11 items-center text-xs font-semibold text-foreground underline underline-offset-4 hover:text-gold-ink"
          >
            {t("deen.public.guideLink")}
          </Link>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("deen.public.privacy")}
        </p>
      </section>""",
            """        <div className="mt-5">
          <DeenHubNav />
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("deen.public.privacy")}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("deen.hub.noAccount")}{" "}
          <Link
            to="/login"
            search={{ redirect: "/deen" }}
            className="font-semibold text-foreground underline underline-offset-4 hover:text-gold-ink"
          >
            {t("deen.hub.signIn")}
          </Link>
        </p>
        <p className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href="#deen-public-adhkar"
            className="tap-44 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:border-emerald-400/50"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-ink" aria-hidden /> Morning &amp; Evening Adhkar
          </a>
          <Link
            to="/blog/match-day-prayer-scheduling"
            className="tap-44 inline-flex min-h-11 items-center text-xs font-semibold text-foreground underline underline-offset-4 hover:text-gold-ink"
          >
            {t("deen.public.guideLink")}
          </Link>
        </p>
      </section>

      <DeenHubSections mode="public" />""",
        ),
    ],
)

# 4) signed-in Deen page: import hub, drop duplicate compass section, add hub
OLD_QIBLA = """          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="mt-5"
          >
            <div className="mb-2 flex justify-end px-5">
              <button
                type="button"
                onClick={() => setQiblaFull(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-4 text-[10px] font-bold uppercase tracking-[0.22em] text-gold-ink shadow-xs transition hover:border-gold/70 active:scale-95"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                {t("tabs.deen.fullScreen")}
              </button>
            </div>
            <QiblaCompass
              coords={coords}
              onRequestLocation={() => requestLocation({ notify: true } as any)}
            />
            <QiblaFullScreen
              open={qiblaFull}
              onClose={() => setQiblaFull(false)}
              coords={coords}
              onRequestLocation={() => requestLocation({ notify: true } as any)}
            />
          </motion.section>

"""

patch(
    "src/routes/_tabs.deen.tsx",
    [
        (
            'import { PublicDeenView } from "@/components/deen/PublicDeenView";',
            'import { PublicDeenView } from "@/components/deen/PublicDeenView";\nimport { DeenHubNav, DeenHubSections } from "@/components/deen/DeenHub";',
        ),
        (
            'import { QiblaCompass } from "@/components/deen/QiblaCompass";\nimport { QiblaFullScreen } from "@/components/deen/QiblaFullScreen";\n',
            "",
        ),
        (
            "AlertTriangle, Info, Settings as SettingsIcon, Maximize2 } from \"lucide-react\";",
            "AlertTriangle, Info, Settings as SettingsIcon } from \"lucide-react\";",
        ),
        (
            "  const [qiblaFull, setQiblaFull] = useState(false);\n",
            "",
        ),
        (
            """        </div>
      </section>

      <section className="mx-5 mt-5 overflow-hidden rounded-[var(--radius-card)] border border-gold/30 bg-gradient-onyx p-5 shadow-depth-2">""",
            """        </div>
      </section>

      <div className="mx-5 mt-5">
        <DeenHubNav />
      </div>

      <DeenHubSections mode="member" />

      <section className="mx-5 mt-5 overflow-hidden rounded-[var(--radius-card)] border border-gold/30 bg-gradient-onyx p-5 shadow-depth-2">""",
        ),
        (OLD_QIBLA, ""),
    ],
)
print("all patches applied")

/**
 * "Open in ILWIR app" handoff pill.
 *
 * Rendered on public preview surfaces (invite, /session/<slug>,
 * /join/<slug>) when the viewer is in a mobile browser AND we detect the
 * PWA is installed. Tapping it triggers `launchInstalledApp()` which lets
 * supported browsers capture the link into the installed app.
 */
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Smartphone } from "lucide-react";
import { detectInstalledApp, launchInstalledApp } from "@/lib/app-handoff";
import { track } from "@/lib/analytics";

export function InstalledAppBanner({
  href,
  source,
}: {
  /** Deep-link URL to open inside the installed app. Defaults to current. */
  href?: string;
  /** Analytics tag for which preview surface surfaced this banner. */
  source: "invite" | "session-slug" | "join-slug";
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    detectInstalledApp().then((res) => {
      if (cancelled) return;
      // Don't show inside the PWA itself.
      if (res.standalone) return;
      if (res.installed) {
        setShow(true);
        track("handoff.banner_shown", { source, detection: res.source });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (!show) return null;

  return (
    <AnimatePresence>
      <motion.button
        type="button"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        onClick={() => {
          track("handoff.tap", { source });
          launchInstalledApp(href);
        }}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.25em] text-emerald-glow backdrop-blur"
      >
        <Smartphone className="h-3.5 w-3.5" />
        Open in ILWIR app
      </motion.button>
    </AnimatePresence>
  );
}

import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Reads Barakah preferences from profiles_private and applies them as
 * data attributes on <html>, so CSS in styles.css can react globally:
 *
 *   [data-barakah="on"]  → calmer pacing + Islamic ambient cues
 *   [data-glow="on"]     → subtle gold halo across surfaces
 *   [data-ramadan="on"]  → Ramadan ambience (auto when in Ramadan window)
 *   [data-friday="on"]   → Jumu'ah accent (only on Fridays)
 */

const RAMADAN_WINDOWS: Array<{ start: string; end: string }> = [
  { start: "2024-03-10", end: "2024-04-09" },
  { start: "2025-02-28", end: "2025-03-30" },
  { start: "2026-02-17", end: "2026-03-19" },
  { start: "2027-02-07", end: "2027-03-09" },
  { start: "2028-01-28", end: "2028-02-26" },
  { start: "2029-01-16", end: "2029-02-15" },
  { start: "2030-01-05", end: "2030-02-04" },
];

function isRamadanNow(): boolean {
  const now = new Date().toISOString().slice(0, 10);
  return RAMADAN_WINDOWS.some((w) => now >= w.start && now <= w.end);
}

function isFridayNow(): boolean {
  return new Date().getDay() === 5;
}

function apply(attr: string, on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.setAttribute(attr, "on");
  else document.documentElement.removeAttribute(attr);
}

export function BarakahAmbience() {
  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id;
      if (!uid || cancelled) {
        // Signed-out defaults: barakah on, no glow, no ramadan.
        apply("data-barakah", true);
        apply("data-glow", false);
        apply("data-ramadan", false);
        apply("data-friday", isFridayNow());
        return;
      }
      const { data } = await supabase
        .from("profiles_private")
        .select("barakah_mode, glow_mode, ramadan_auto_detect, friday_reminder")
        .eq("id", uid)
        .maybeSingle();
      if (cancelled) return;
      const barakah = (data as any)?.barakah_mode ?? true;
      const glow = (data as any)?.glow_mode ?? false;
      const ramadanAuto = (data as any)?.ramadan_auto_detect ?? true;
      const friday = (data as any)?.friday_reminder ?? true;
      apply("data-barakah", !!barakah);
      apply("data-glow", !!glow);
      apply("data-ramadan", !!ramadanAuto && isRamadanNow());
      apply("data-friday", !!friday && isFridayNow());
    }

    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      load();
    });

    // Re-evaluate Ramadan / Friday flags every hour without a page reload.
    const id = window.setInterval(load, 60 * 60 * 1000);

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      window.clearInterval(id);
    };
  }, []);

  return null;
}

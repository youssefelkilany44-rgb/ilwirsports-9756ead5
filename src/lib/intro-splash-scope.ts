/**
 * Where the launch cinematic belongs (FR-I01).
 *
 * The splash is a PWA install moment, not a web moment. It may play ONLY when
 * all of these are true:
 *   1. The path is the app root (`/`, or a locale-prefixed root like `/en-my`).
 *      Never on /store, /sessions, /blog, or any other surface — a visitor who
 *      clicked a search result or a store link came for that content, not for
 *      a brand film in front of it.
 *   2. The app is running installed — `display-mode: standalone`. A browser
 *      tab already has chrome and context; the cinematic belongs to the
 *      launched-from-homescreen arrival.
 *   3. It has not played before on this install (persisted in localStorage).
 *
 * This replaces the old allow-list of "content landing" prefixes: the rule is
 * now deny-everything-except-root-standalone-first-launch.
 */

/** Persisted across launches — the splash is once per install, not per session. */
export const INTRO_SPLASH_PLAYED_KEY = "ilwir:intro-shown";

/** `/en-my`, `/ms-my/...` and friends carry the same pages under a locale. */
const LOCALE_SEGMENT = /^\/[a-z]{2}-[a-z]{2}(?=\/|$)/;

export interface IntroSplashEnv {
  /** `matchMedia("(display-mode: standalone)").matches` */
  standalone: boolean;
  /** Already played on this install (localStorage / current session). */
  alreadyPlayed: boolean;
}

/**
 * True only when the cinematic is allowed to play: app root, installed
 * display mode, first launch. Everything else is denied.
 */
export function shouldPlayIntroSplash(pathname: string, env: IntroSplashEnv): boolean {
  if (!env.standalone || env.alreadyPlayed) return false;
  const path = pathname.replace(LOCALE_SEGMENT, "") || "/";
  return path === "/";
}

/** True when running as an installed PWA (standalone display mode). */
export function isStandaloneDisplayMode(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari pre-13 homescreen launches expose this instead.
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

/** Read the persisted "already played" flag (tolerant of blocked storage). */
export function readIntroSplashPlayed(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SPLASH_PLAYED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist that the cinematic has played on this install. */
export function markIntroSplashPlayed(): void {
  try {
    window.localStorage.setItem(INTRO_SPLASH_PLAYED_KEY, "1");
  } catch {
    // Storage blocked (private mode) — worst case the splash replays once.
  }
}

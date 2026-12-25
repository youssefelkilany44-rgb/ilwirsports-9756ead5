import {
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
  Link,
  Outlet,
} from "@tanstack/react-router";
import { SPORT_META, getSportMeta, sportDisplayName } from "@/lib/allowed-sports";
import { shouldAdoptSportSeed } from "@/lib/session-rules";
import { useSportsCatalog } from "@/hooks/use-sports-catalog";
import { useApp } from "@/lib/store";
import { useEffect, useMemo, useRef, useState, useId, isValidElement, cloneElement, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { HostLimitNudge } from "@/components/membership/HostLimitNudge";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crop,
  Flame,
  ImageOff,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Repeat,
  ScanLine,
  Shield,
  ShieldCheck,
  Sparkles,
  SunDim,
  Type,
  Users,
  Eye,
  Globe2,
  UsersRound,
  Camera,
  LayoutGrid,
  Sliders,
  CheckCircle2,
  Unlock,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { SessionVenueField } from "@/components/sessions/SessionVenueField";
import { isVenueCompatibleWithSport } from "@/lib/venues-utils";
import { CompletionScene, PremiumButton, PremiumCard } from "@/components/ui/ilwir";
import { StickyActionBar } from "@/components/layout/StickyActionBar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";
import { getClientUserId } from "@/lib/require-auth-client";
import { authBoot } from "@/lib/auth-boot";
import { requireAuthClient } from "@/lib/require-auth-client";
import { listMyClubs } from "@/lib/clubs.functions";
import {
  createSession,
  checkSessionCreateCommit,
  preflightSplitCreateQr,
  getSessionJoinedCount,
  findSameSlotSession,
} from "@/lib/sessions.functions";
import { reportClientError } from "@/lib/error-reporter";
import { getHostedSessionReuseTemplate } from "@/lib/sessions-reuse.functions";
import {
  checkSessionPayment,
  perHeadCents,
  splitBreakdown,
} from "@/lib/session-payment-rules";
import { searchVenuesFn } from "@/lib/venues.functions";
import { useGeoStore } from "@/lib/geo";
import { useRegionContext } from "@/lib/region-context";
import { isAllowedImage } from "@/lib/payment-image-utils";
import { validatePaymentQr, type QrErrorCode } from "@/lib/qr-validator";
import { verifyReusableSplitHalvesQr } from "@/lib/sessions/split-halves-qr";
import { splitQrPreflightFeedback } from "@/lib/sessions/split-halves-qr-feedback";
import { reportScanAnalytics, inferImageSource } from "@/lib/scan-analytics";
import { track } from "@/lib/analytics";
import { useOnceAction } from "@/hooks/use-once-action";
import { classifyCreateRefusal, createRefusalText, type CreateRefusal } from "@/lib/session-create-refusal";
import { UploadGuidanceCard } from "@/components/sessions/UploadGuidanceCard";
import { SportSettingsPanel } from "@/components/sessions/SportSettingsPanel";
import {
  sanitizeSportSettings,
  getDefaultSportSettings,
  isSportSettingsValid,
  validateSportSettings,
} from "@/lib/sport-settings";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { isValidSessionWindow } from "@/lib/session-wizard-window";
import {
  TeamsLineupStep,
  DEFAULT_TEAMS_LINEUP,
  lineupSavePayload,
  lineupTeamsPayload,
  lineupSportSupported,
  resolveTeamsLineup,
  hostSeatFromDraft,
  whatsappLinkProblem,
} from "@/components/lineup/TeamsLineupStep";
import { HostSeatPicker, hostSeatSlotOptions } from "@/components/lineup/HostSeatPicker";
import { claimLineupSpot, saveSessionLineupSettings, setSessionWhatsappLink } from "@/lib/lineup/lineup.functions";
import { capacityForLineup } from "@/lib/lineup/capacity";
import { getInitialLocale, translate, useI18n } from "@/lib/i18n";
import { useFeatureFlag } from "@/lib/feature-flags";
import { BackButton } from "@/components/navigation/BackButton";
import { SplitHalvesHostSetup } from "@/components/sessions/SplitHalvesHostSetup";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  type SplitHalvesConfig,
  splitHalvesPriceForChoice,
  splitHalvesHasMixedPaymentClasses,
  splitHalvesPriceSummary,
  splitHalvesTierLabel,
  splitHalvesSegmentsExceedWindow,
  sessionWindowMinutes,
} from "@/lib/sessions/split-halves";

export const Route = createFileRoute("/sessions/new")({
  beforeLoad: async () => requireAuthClient(),
  head: () => ({ meta: [{ title: translate(getInitialLocale(), "sessions.create.pageTitle") }] }),
  component: NewSessionPage,
});

const STEPS = ["basics", "format", "sport", "community", "review"] as const;
const STEP_ICONS = [Type, LayoutGrid, Sliders, UsersRound, CheckCircle2] as const;
const SKILL = ["any", "beginner", "intermediate", "advanced", "pro"] as const;
const VIS = [
  { v: "public", l: "vis.public", icon: Globe2, hint: "vis.publicHint" },
  { v: "club", l: "vis.club", icon: Shield, hint: "vis.clubHint" },
  { v: "private", l: "vis.private", icon: Lock, hint: "vis.privateHint" },
  { v: "unlisted", l: "vis.unlisted", icon: Eye, hint: "vis.unlistedHint" },
] as const;
const GENDER = [
  { v: "mixed", l: "gender.mixed" },
  { v: "men", l: "gender.men" },
  { v: "women", l: "gender.women" },
] as const;
const ACCESS = [
  { v: "open", l: "Open", hint: "All skills welcome" },
  { v: "recommend", l: "Recommend", hint: "Suggest the level" },
  { v: "enforce", l: "Enforce", hint: "Strict gating" },
] as const;
const CURRENCIES = ["MYR", "SGD", "USD", "GBP", "AUD"] as const;
const FEE_MODES = [
  { v: "free", l: "fee.free" },
  { v: "split", l: "split.equal" },
  { v: "fixed", l: "split.fixed" },
] as const;
const RECURRENCE = [
  { v: null as string | null, l: "recurrence.oneoff" },
  { v: "FREQ=DAILY", l: "recurrence.daily" },
  { v: "FREQ=WEEKLY", l: "recurrence.weekly" },
  { v: "FREQ=WEEKLY;INTERVAL=2", l: "recurrence.biweekly" },
  { v: "FREQ=MONTHLY", l: "recurrence.monthly" },
] as const;

const TONE_RING: Record<string, string> = {
  emerald: "from-emerald-core/30 to-emerald-glow/10",
  gold: "from-gold/30 to-amber-300/10",
  sky: "from-sky-400/30 to-cyan-300/10",
  rose: "from-rose-400/30 to-pink-300/10",
  violet: "from-violet-400/30 to-fuchsia-300/10",
  amber: "from-amber-400/30 to-orange-300/10",
  cyan: "from-cyan-400/30 to-teal-300/10",
  lime: "from-lime-400/30 to-emerald-300/10",
};

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SEED_WEEKDAY = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/;
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * A seed title carries a weekday ("Friday Night Futsal"), but the date is chosen
 * separately. Left alone, a host who books a Thursday gets a card that says
 * Friday. The weekday has to follow the date it belongs to.
 */
export function alignSeedToDate(seed: string, startAt: string): string {
  if (!seed) return seed;
  const when = startAt ? new Date(startAt) : null;
  if (!when || isNaN(when.getTime())) return seed;
  if (!SEED_WEEKDAY.test(seed)) return seed;
  return seed.replace(SEED_WEEKDAY, WEEKDAY_NAMES[when.getDay()]);
}

/**
 * True when `title` is this seed with any weekday in its weekday slot - i.e. a
 * seed we generated, not words the host typed. Any weekday, because a title
 * already aligned to an earlier date must still be recognised as derived.
 */
export function isSeedDerived(title: string, seed: string): boolean {
  if (!seed) return false;
  if (!SEED_WEEKDAY.test(seed)) return title === seed;
  const escaped = seed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = escaped.replace(
    SEED_WEEKDAY,
    "(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)",
  );
  return new RegExp(`^${pattern}$`).test(title);
}

const DRAFT_KEY = "ilwir:session-wizard-draft:v1";

const DEFAULT_FORM = {
  title: "",
  title_locked: false,
  title_prev: null as string | null,
  description: "",
  sport_id: null as string | null,
  sport_name: null as string | null,
  start_at: "",
  end_at: "",
  venue_id: null as string | null,
  venue_name: "",
  venue_address: "",
  venue_city: null as string | null,
  venue_type: "outdoor" as "indoor" | "outdoor",
  venue_sport_slugs: [] as string[],
  lat: null as number | null,
  lng: null as number | null,
  capacity: 12,
  fee_mode: "free" as "free" | "split" | "fixed",
  fee_cents: 0,
  // The club this session belongs to. The server already refuses a club the
  // creator does not own or admin (assertHostCanPostToClub), so the picker only
  // ever offers clubs that check will pass.
  club_id: null as string | null,
  // New-session-only opt-in. Deliberately absent from server create payload
  // until atomic package joins, price/receipt matching and MCP are released.
  split_halves: null as SplitHalvesConfig | null,
  currency: "MYR" as (typeof CURRENCIES)[number],
  visibility: "public" as "public" | "private" | "club" | "unlisted",
  min_skill: null as string | null,
  access: "open" as "open" | "private",
  gender: "mixed" as "mixed" | "men" | "women",
  recurrence_rule: null as string | null,
  game_template: null as null | "casual" | "king_stay" | "league" | "mini_playoff",
  min_games_per_team: null as number | null,
  include_host: true,
  play_format: null as string | null,
  photographer: false,
  payment_qr_url: null as string | null,
  payment_qr_verified: false,
  sport_settings: {} as Record<string, string | string[] | boolean>,
  // FR-011 Teams & lineup. Saved after the session exists; never blocks the create.
  lineup: DEFAULT_TEAMS_LINEUP,
  // Where the host sits when `include_host` is on. Claimed after the lineup
  // settings exist — a slot cannot exist before that.
  host_team_index: 0,
  host_slot_key: null as string | null,
};

/** Fee on legacy sessions is unchanged. New mode uses the host's full-game tier. */
function wizardFeeCents(form: any, capacity: number): number {
  if (SPLIT_HALVES_RELEASE_ENABLED && form.split_halves) {
    return splitHalvesPriceForChoice(form.split_halves, form.split_halves.halves_count);
  }
  return perHeadCents(form.fee_mode, Number(form.fee_cents) || 0, capacity || 1);
}

function canonicalizeLineupCapacity<T extends Record<string, any>>(form: T): T {
  const lineup = form.lineup ?? DEFAULT_TEAMS_LINEUP;
  if (!lineup.enabled || !lineupSportSupported(form.sport_name)) return form;
  const formation = resolveTeamsLineup(form.sport_name, form.play_format, lineup);
  const resolved = capacityForLineup(
    formation,
    lineup.teamCount,
    Number(form.capacity) || 0,
    lineup.benchPerTeam,
  );
  if (!resolved) return form;
  // Only the capacity is pinned. Leaving `benchPerTeam` untouched keeps the
  // "explicit host choice only" contract: a create-time lineup save omits the
  // bench and the server derives the same value from this capacity.
  return {
    ...form,
    capacity: resolved.capacity,
  };
}

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * How long the completion scene holds the "creating" state before offering
 * recovery. The original request is never retried automatically: a late or
 * lost response means the outcome is unknown, not that creation failed.
 */
export const SESSION_CREATE_RECOVERY_MS = 8000;

/**
 * Only errors the server raises before it writes are safe to treat as a
 * definite refusal. Anything else — transport failure, timeout, gateway error,
 * an unexpected server message — may have committed the row, so it stays
 * "unknown" and the host is never invited to submit again.
 */
const DEFINITE_CREATE_REFUSAL_RE =
  /^(MEMBERSHIP_REQUIRED:|MEMBERSHIP_RESOLUTION_FAILED:|HOST_CAP_BUSY_RETRY(?:$|[\s:])|HOST_CAP_READ_COMMITTED_REQUIRED(?:$|[\s:])|SPLIT_HALVES_NOT_RELEASED:|SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED:|SPLIT_HALVES_HOSTING_DISABLED:|SPLIT_HALVES_PRICE_MISMATCH:|SPLIT_HALVES_SERIES_PENDING:|SPLIT_HALVES_QR_UNTRUSTED:|SPLIT_HALVES_QR_UNREADABLE:|SPLIT_HALVES_QR_NOT_REUSABLE:|SPLIT_HALVES_QR_STORAGE_UNAVAILABLE:|SPLIT_HALVES_QR_SERVER_UNAVAILABLE:|SPLIT_HALVES_QR_IMAGE_TOO_LARGE:|SPLIT_HALVES_ATTESTATION_INPUT_INVALID|SPLIT_HALVES_ATTESTATION_UNAVAILABLE|Invalid sport settings:|A club challenge needs BOTH|A club cannot challenge itself\.|Only an owner or admin|Unknown club in challenge fixture\.|Membership resolution failed:|Session capacity is unavailable$)/;

function normalizeCreateErrorMessage(message: unknown, fallback: string): string {
  if (typeof message === "string") return message;
  if (typeof message === "object" && message !== null && "s" in message && typeof message.s === "string") {
    return message.s;
  }
  return fallback;
}

function isDefiniteCreateRefusal(message: string) {
  // The classifier adds refusals raised before any commit that the pattern
  // above predates (input validation, expired sign-in, missing payment QR).
  return DEFINITE_CREATE_REFUSAL_RE.test(message.trim()) || classifyCreateRefusal(message) !== null;
}

type CreateOutcome = "idle" | "submitting" | "delayed" | "unknown" | "succeeded";

const wizardSlotsCountRequests = new Map<string, Promise<{ count: number }>>();

/**
 * The SSR beforeLoad auth gate intentionally cannot read browser storage.
 * On hydration TanStack may reuse the already-loaded route without rerunning
 * beforeLoad; therefore guard the component itself. Never paint the private
 * host wizard until the canonical auth boot resolves to a user.
 */
function NewSessionPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [authorized, setAuthorized] = useState(false);
  useEffect(() => {
    let active = true;
    const resolve = () => {
      if (!active) return;
      const state = authBoot.getState();
      // Auth boot's ~900ms timeout means "still unknown", NOT signed out.
      // Await actual getSession/auth-event confirmation before redirecting.
      if (!state.authConfirmed) return;
      if (state.user) {
        setAuthorized(true);
      } else {
        navigate({
          to: "/login",
          search: { redirect: "/sessions/new" } as never,
          replace: true,
        });
      }
    };
    const unsubscribe = authBoot.subscribe(resolve);
    void authBoot.ready().then(resolve).catch(() => {
      // Failed boot alone cannot prove anonymous. Wait for a verified event,
      // and leave the explicit sign-in link below as a manual recovery.
    });
    resolve();
    return () => { active = false; unsubscribe(); };
  }, [navigate]);

  if (!authorized) {
    return (
      <div role="status" className="min-h-[70vh] flex flex-col items-center justify-center gap-4 bg-background px-6 text-center text-sm text-muted-foreground">
        <p>{t("sessions.create.auth.checking")}</p>
        <Link to="/login" search={{ redirect: "/sessions/new" } as never}
          className="rounded-full border border-emerald-500/40 px-5 py-3 text-xs font-semibold text-foreground">
          {t("sessions.create.auth.signInInstead")}
        </Link>
      </div>
    );
  }
  return <NewSessionEditor />;
}

function NewSessionEditor() {
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const { t } = useI18n();
  const stepLabel = (s: string) =>
    t(s === "sport" ? "sessions.create.sport.label" : `sessions.create.steps.${s}`);
  const splitHalvesHostingAllowed = useFeatureFlag("split_halves_hosting")?.enabled === true;
  // A staff availability switch should update an open host wizard without
  // a manual refresh. Poll only while this editor is mounted, not site-wide.
  useEffect(() => {
    const refresh = () => void qc.invalidateQueries({ queryKey: ["feature_flags"] });
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [qc]);
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [completion, setCompletion] = useState<{
    id: string;
    title: string;
    /** Additional occurrences created for a recurring session. */
    seriesCreated?: number;
    /** Whether recurrence was not requested, completed, or confirmed after the parent was saved. */
    seriesStatus?: "created" | "deferred" | "failed" | "unknown" | "not_requested" | "no_additional_occurrences";
  } | null>(null);
  // Live session id, set immediately after server returns — drives realtime slots indicator.
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);
  // Where the original create request stands. `delayed` and `unknown` both keep
  // the completion scene open without claiming success, and neither ever
  // triggers a second create.
  const [createOutcome, setCreateOutcome] = useState<CreateOutcome>("idle");
  // A server refusal stays on screen beside the Create button until the host
  // dismisses it or tries again; a toast alone can be missed.
  const [createRefusal, setCreateRefusal] = useState<{ refusal: CreateRefusal; text: string } | null>(null);
  const recoveryTimerRef = useRef<number | null>(null);
  // Once the row exists, a still-pending draft debounce must not rewrite the
  // draft we just cleared on the way to the session page.
  const createSucceededRef = useRef(false);
  // F69 - set only by "Create anyway" on the same-slot warning, so a second submit in the same
  // mount does not warn again. Reset on unmount with the rest of the wizard state.
  const sameSlotAcknowledgedRef = useRef(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [reuseStatus, setReuseStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [reuseOriginalQr, setReuseOriginalQr] = useState<string | null>(null);
  const [reuseRetry, setReuseRetry] = useState(0);
  const getReuseTemplate = useServerFn(getHostedSessionReuseTemplate);
  const hydratedRef = useRef(false);
  const [form, setForm] = useState<any>(DEFAULT_FORM);

  // Clubs this host may attach the session to. Owner and admin only: the
  // server's assertHostCanPostToClub refuses anything else, so offering more
  // would be a button that fails after the player has filled five steps.
  const fetchMyClubs = useServerFn(listMyClubs);
  const { data: myClubRows } = useQuery({
    queryKey: ["my-clubs"],
    queryFn: () => fetchMyClubs() as Promise<any[]>,
    staleTime: 60_000,
  });
  const manageableClubs = useMemo(
    () =>
      ((myClubRows ?? []) as any[])
        .filter((c) => c.role === "owner" || c.role === "admin")
        .map((c) => ({ id: String(c.id), name: String(c.name) })),
    [myClubRows],
  );

  // /sessions/new?club=<id> — the club page's "Host a session" button lands
  // here with the club already chosen, so the link is one tap in both
  // directions rather than a picker the host has to find again.
  useEffect(() => {
    if (typeof window === "undefined" || manageableClubs.length === 0) return;
    const wanted = new URLSearchParams(window.location.search).get("club");
    if (!wanted) return;
    if (!manageableClubs.some((c) => c.id === wanted)) return;
    setForm((f: any) => (f.club_id === wanted ? f : { ...f, club_id: wanted }));
  }, [manageableClubs]);

  // NOTE: `form` is the single source of truth for every step. Step
  // sub-components are stateless consumers of `form`/`update`, so going
  // back/forward between steps cannot drop title, venue, sport_settings,
  // payment QR, etc. Each step remounts on transition for animation, but
  // its inputs read straight from this parent state.
  const update = (p: Partial<typeof form>) =>
    setForm((f: any) => canonicalizeLineupCapacity({ ...f, ...p }));

  // ---- Venue preloading ----
  // Reuse the globally warmed geolocation + region so the venues query key
  // matches what VenuePickerSheet uses. We prefetch:
  //   1. The "all sports" list on mount (instant, ready-to-show baseline).
  //   2. The sport-specific list as soon as the user picks a sport.
  // Both populate the same query cache that VenuePickerSheet reads, so the
  // first tap on "Pick a venue" never blocks on a network round-trip.
  const geoLat = useGeoStore((s) => s.lat);
  const geoLng = useGeoStore((s) => s.lng);
  const { region } = useRegionContext();
  const searchVenues = useServerFn(searchVenuesFn);

  useEffect(() => {
    const country = region.country ?? null;
    const city = region.city ?? null;
    const lat = geoLat ?? null;
    const lng = geoLng ?? null;
    const prefetch = (sportId: string | null) =>
      qc.prefetchQuery({
        queryKey: ["venues", sportId, "", lat, lng, country, city],
        queryFn: () =>
          searchVenues({
            data: { sportId, q: "", lat, lng, country, city, limit: 40 },
          }),
        staleTime: 30 * 1000,
      });
    // Baseline: all sports.
    prefetch(null);
    // Sport-specific (only once a sport is chosen).
    if (form.sport_id) prefetch(form.sport_id);
  }, [qc, searchVenues, form.sport_id, geoLat, geoLng, region.country, region.city]);

  // Restore draft on mount
  useEffect(() => {
    if (typeof window === "undefined" || hydratedRef.current) return;
    hydratedRef.current = true;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.form) {
          setForm(canonicalizeLineupCapacity({ ...DEFAULT_FORM, ...parsed.form }));
          setStep(Math.min(STEPS.length - 1, Math.max(0, parsed.step ?? 0)));
          setDraftRestored(true);
        }
      }
    } catch {}
  }, []);

  // A host may start a NEW session from one of their history cards.
  // Restore saved drafts first, then explicitly replace them with the
  // owner-authorised template. Nothing is created by opening this link.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sourceId = new URLSearchParams(window.location.search).get("reuse");
    if (!sourceId) return;
    if (!SESSION_ID_RE.test(sourceId)) {
      setReuseStatus("error");
      return;
    }
    let cancelled = false;
    setReuseStatus("loading");
    void getReuseTemplate({ data: { session_id: sourceId } })
      .then((source: any) => {
        if (cancelled) return;
        const next = canonicalizeLineupCapacity({
          ...DEFAULT_FORM,
          title: source.title ?? "",
          title_locked: true,
          description: source.description ?? "",
          sport_id: source.sport_id ?? null,
          sport_name: source.sport_name ?? null,
          venue_id: source.venue_id ?? null,
          venue_name: source.venue_name ?? "",
          venue_address: source.venue_address ?? "",
          venue_city: source.venue_city ?? null,
          venue_type: source.venue_type === "indoor" ? "indoor" : "outdoor",
          lat: source.lat ?? null,
          lng: source.lng ?? null,
          capacity: source.capacity ?? DEFAULT_FORM.capacity,
          fee_mode: Number(source.fee_cents) > 0 ? "fixed" : "free",
          fee_cents: Number(source.fee_cents) > 0 ? source.fee_cents : 0,
          currency: CURRENCIES.includes(source.currency) ? source.currency : "MYR",
          visibility: VIS.some((x) => x.v === source.visibility) ? source.visibility : "public",
          min_skill: source.min_skill ?? null,
          access: source.access === "private" ? "private" : "open",
          gender: GENDER.some((x) => x.v === source.gender) ? source.gender : "mixed",
          game_template: source.game_template ?? null,
          min_games_per_team: source.min_games_per_team ?? null,
          include_host: source.include_host !== false,
          play_format: source.play_format ?? null,
          photographer: source.photographer === true,
          sport_settings: source.sport_settings ?? {},
          // The host keeps their verified bank QR by default (re-signed by
          // the authorised server); no old payment or receipt is copied.
          // Future dates, recurrence and player spots ALWAYS start fresh.
          start_at: "",
          end_at: "",
          recurrence_rule: null,
          payment_qr_url: source.payment_qr_url ?? null,
          payment_qr_verified: source.payment_qr_verified === true,
          lineup: source.lineup ?? DEFAULT_TEAMS_LINEUP,
          host_team_index: 0,
          host_slot_key: null,
        });
        setForm(next);
        setReuseOriginalQr(source.payment_qr_url ?? null);
        setStep(0);
        setDraftRestored(false);
        try { window.localStorage.removeItem(DRAFT_KEY); } catch {}
        setReuseStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setReuseStatus("error");
      });
    return () => { cancelled = true; };
  }, [getReuseTemplate, reuseRetry]);

  // Persist draft (debounced via timeout)
  useEffect(() => {
    if (typeof window === "undefined" || !hydratedRef.current) return;
    // The session exists: a debounce left over from the last edit must not
    // resurrect the draft after clearDraft().
    if (createSucceededRef.current) return;
    const t = window.setTimeout(() => {
      // Re-check at fire time: the session may have been created while this
      // debounce was waiting.
      if (createSucceededRef.current) return;
      try {
        // skip empty drafts
        const meaningful =
          form.title || form.sport_id || form.start_at || form.lat || form.venue_address;
        if (!meaningful) return;
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, step, savedAt: Date.now() }));
      } catch {}
    }, 350);
    return () => window.clearTimeout(t);
  }, [form, step]);

  const clearDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {}
    setDraftRestored(false);
  };

  const discardDraft = () => {
    clearDraft();
    setForm(DEFAULT_FORM);
    setStep(0);
    toast.success(t("sessions.create.draft.cleared"));
  };

  const { data: sports } = useSportsCatalog({ allowedOnly: true });

  const sportMeta = getSportMeta(form.sport_name);

  // Keep a seed-derived weekday in step with the date. Anything the host typed
  // is never touched: the title only moves while it still matches a seed.
  useEffect(() => {
    if (!sportMeta) return;
    setForm((f: any) => {
      if (f.title_locked) return f;
      const seeds: string[] = sportMeta.titleSeeds ?? [];
      const current = (f.title ?? "").trim();
      if (!current) return f;
      const seed = seeds.find((s) => isSeedDerived(current, s));
      if (!seed) return f;
      const aligned = alignSeedToDate(seed, f.start_at);
      return aligned === f.title ? f : { ...f, title: aligned };
    });
  }, [form.start_at, sportMeta?.name]);

  // AI suggestions: when sport changes, gently nudge capacity & duration & title,
  // and seed the per-sport defaults so the SportSettingsPanel never starts empty.
  useEffect(() => {
    if (!sportMeta) return;
    setForm((f: any) => {
      const next: any = { ...f };
      // Fill the title from the sport ONLY when the field is empty or still
      // holds a seed we generated. This used to overwrite whatever was in the
      // box whenever the sport changed, so a host who typed their own name for
      // their game ("QA linkage walk session") had it replaced with "Friday
      // Night Futsal" with no prompt and no explanation. The title is the
      // organiser's own words; a suggestion fills a blank, it does not edit a
      // person. The chips below the field stay clickable for an explicit swap.
      if (!f.title_locked) {
        if (
          shouldAdoptSportSeed(f.title ?? "", sportMeta.titleSeeds as string[], isSeedDerived)
        ) {
          next.title_prev = f.title ?? "";
          next.title = alignSeedToDate(sportMeta.titleSeeds[0], f.start_at);
        }
      }
      // nudge capacity to recommended if the user hasn't strayed far
      if (
        f.capacity === 12 ||
        f.capacity < sportMeta.capacityRange[0] ||
        f.capacity > sportMeta.capacityRange[1]
      ) {
        next.capacity = sportMeta.recommendedCapacity;
      }
      // auto-derive end_at when start_at exists
      if (f.start_at) {
        const start = new Date(f.start_at);
        if (!isNaN(start.getTime())) {
          const end = new Date(start.getTime() + sportMeta.defaultDurationMin * 60000);
          next.end_at = toLocalInput(end);
        }
      }
      // Seed sport_settings defaults only when empty so user choices survive
      // when they bounce between steps. Sanitize what they had so any value
      // that no longer fits the new sport's schema gets dropped.
      const current = f.sport_settings ?? {};
      const sanitized = sanitizeSportSettings(sportMeta.name, current);
      next.sport_settings =
        Object.keys(sanitized).length === 0 ? getDefaultSportSettings(sportMeta.name) : sanitized;
      return canonicalizeLineupCapacity(next);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sportMeta?.name]);

  // Auto-update end when start changes if no end set or end <= start
  useEffect(() => {
    if (!form.start_at || !sportMeta) return;
    const start = new Date(form.start_at);
    if (isNaN(start.getTime())) return;
    const cur = form.end_at ? new Date(form.end_at) : null;
    if (!cur || cur.getTime() <= start.getTime()) {
      const end = new Date(start.getTime() + sportMeta.defaultDurationMin * 60000);
      setForm((f: any) => ({ ...f, end_at: toLocalInput(end) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.start_at]);

  const create = useServerFn(createSession);
  const checkCommittedCreate = useServerFn(checkSessionCreateCommit);
  const checkSplitQr = useServerFn(preflightSplitCreateQr);
  const checkSameSlot = useServerFn(findSameSlotSession);
  const saveLineup = useServerFn(saveSessionLineupSettings);
  const saveLink = useServerFn(setSessionWhatsappLink);

  const tagline = useMemo(() => {
    if (!sportMeta) return "";
    const venue = form.venue_name?.split(",")[0] || t("sessions.create.seat.yourSpot");
    const seeds = [
      t("sessions.create.tagline.at", { title: form.title || sportMeta.titleSeeds[0], venue }),
      t("sessions.create.tagline.brotherhood", { sport: sportMeta.name }),
      t("sessions.create.tagline.squadUp", { sport: sportMeta.name, count: form.capacity }),
    ];
    return seeds[Math.min(2, Math.max(0, form.title.length % 3))];
  }, [sportMeta, form.title, form.venue_name, form.capacity]);

  function minGamesValid() {
    if (!form.game_template) return true;
    const n = Number(form.min_games_per_team);
    return Number.isInteger(n) && n >= 1 && n <= 50;
  }

  function playFormatRequired() {
    return form.sport_name === "Football" || form.sport_name === "Futsal";
  }
  function playFormatValid() {
    return !playFormatRequired() || !!form.play_format;
  }

  function canAdvance(s: number) {
    const current = canonicalizeLineupCapacity(form);
    // 0 Basics: title + sport + start + venue picked
    if (s === 0)
      return !!form.title && !!form.sport_id && form.lat != null && form.lng != null &&
        isValidSessionWindow(form.start_at, form.end_at, Date.now());
    // 1 Format: capacity valid, play format (if required), min games valid
    if (s === 1) return current.capacity >= 2 && minGamesValid() && playFormatValid() &&
      !(SPLIT_HALVES_RELEASE_ENABLED && form.split_halves && splitHalvesHasMixedPaymentClasses(form.split_halves)) &&
      // F62: a package ladder that outlasts the session cannot leave this step.
      !(SPLIT_HALVES_RELEASE_ENABLED && form.split_halves &&
        splitHalvesSegmentsExceedWindow(
          form.split_halves,
          sessionWindowMinutes(form.start_at, form.end_at),
        ));
    // 2 Sport settings: schema-level validation
    if (s === 2) return isSportSettingsValid(form.sport_name, form.sport_settings);
    // 3 Community & Access: fee and QR are one setting. Everything else on
    // this step has a default, but a fee with no QR asks players for money and
    // shows them nothing to pay to.
    if (s === 3)
      return checkSessionPayment({
        fee_cents: wizardFeeCents(form, Number(current.capacity) || 1),
        payment_qr_url: form.payment_qr_url,
      }).ok;
    return true;
  }

  const clearRecoveryTimer = () => {
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
  };

  /**
   * Arm the delayed-recovery prompt for the in-flight create. It only flips a
   * presentation state — the request keeps running and is never re-issued.
   */
  const armRecoveryTimer = () => {
    clearRecoveryTimer();
    recoveryTimerRef.current = window.setTimeout(() => {
      recoveryTimerRef.current = null;
      setCreateOutcome((prev) => (prev === "submitting" ? "delayed" : prev));
    }, SESSION_CREATE_RECOVERY_MS);
  };

  useEffect(() => () => clearRecoveryTimer(), []);

  const openMembership = () => navigate({ to: "/membership" as never });
  const openSignIn = () => navigate({ to: "/login", search: { redirect: "/sessions/new" } as never });

  async function submit() {
    const createForm = canonicalizeLineupCapacity(form);
    const requestedFormation = createForm.lineup?.enabled
      ? resolveTeamsLineup(createForm.sport_name, createForm.play_format, createForm.lineup)
      : null;
    if (
      requestedFormation &&
      !capacityForLineup(
        requestedFormation,
        createForm.lineup.teamCount,
        Number(createForm.capacity) || 0,
        createForm.lineup.benchPerTeam,
      )
    ) {
      return toast.error(t("sessions.create.err.lineupTooBig"));
    }
    if (!canAdvance(0)) return toast.error(t("sessions.create.err.requiredFields"));
    if (createForm.split_halves && !splitHalvesHostingAllowed) {
      return toast.error(t("sessions.create.err.splitHidden"));
    }
    if (SPLIT_HALVES_RELEASE_ENABLED && createForm.split_halves &&
      splitHalvesHasMixedPaymentClasses(createForm.split_halves)) {
      return toast.error(t("sessions.create.err.splitMixedPricing"));
    }
    if (SPLIT_HALVES_RELEASE_ENABLED && createForm.split_halves) {
      const splitWindowConflict = splitHalvesSegmentsExceedWindow(
        createForm.split_halves,
        sessionWindowMinutes(createForm.start_at, createForm.end_at),
      );
      if (splitWindowConflict) return toast.error(splitWindowConflict);
    }
    if (!canAdvance(1)) return toast.error(t("sessions.create.err.setCapacityFormat"));
    if (SPLIT_HALVES_RELEASE_ENABLED && createForm.split_halves && !createForm.lineup?.enabled) {
      return toast.error(t("sessions.create.err.splitNeedsLineup"));
    }
    if (SPLIT_HALVES_RELEASE_ENABLED && createForm.split_halves && createForm.recurrence_rule) {
      return toast.error(t("sessions.create.err.splitRecurring"));
    }
    const payCheck = checkSessionPayment({
      fee_cents: wizardFeeCents(form, Number(createForm.capacity) || 1),
      payment_qr_url: form.payment_qr_url,
    });
    if (!payCheck.ok) return toast.error(payCheck.reason!);
    if (SPLIT_HALVES_RELEASE_ENABLED && createForm.split_halves &&
        wizardFeeCents(form, Number(createForm.capacity) || 1) > 0) {
      // Verify the actual private QR bytes before any completion animation or
      // session write. A local client QR scan is not server attestation.
      try {
        const result = await checkSplitQr({
          data: { payment_qr_url: String(form.payment_qr_url || "") },
        });
        if (!result?.ok) {
          const failure = splitQrPreflightFeedback(result?.code);
          return toast.error(failure.message);
        }
      } catch {
        return toast.error(t("sessions.create.err.qrUnavailable"));
      }
    }
    if (!minGamesValid()) return toast.error(t("sessions.create.err.minGamesRange"));
    const linkProblem = whatsappLinkProblem(form.lineup?.whatsappUrl);
    if (linkProblem) return toast.error(t("sessions.lineup.setup.linkInvalid"));
    if (!playFormatValid())
      return toast.error(t("sessions.create.format.forSport", { sport: form.sport_name }));
    const settingsErrors = validateSportSettings(form.sport_name, form.sport_settings);
    if (Object.keys(settingsErrors).length) {
      return toast.error(Object.values(settingsErrors)[0]!);
    }

    // F69 - the same slot twice is how the list ends up showing one game on two cards with the roster
    // split between them. Warn, name the session it collides with, and let the host decide: two courts
    // at one venue at one time is a real booking and only the host knows which case this is.
    if (!sameSlotAcknowledgedRef.current && form.venue_id) {
      let clash: { id: string; title: string; start_at: string; venue_name?: string | null } | null =
        null;
      try {
        const res = await checkSameSlot({
          data: { venue_id: form.venue_id, start_at: createForm.start_at },
        });
        clash = (res?.session ?? null) as any;
      } catch {
        // A courtesy check must never be the reason a host cannot create a session.
        clash = null;
      }
      if (clash) {
        const when = new Date(clash.start_at).toLocaleString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        });
        const where = (clash.venue_name || form.venue_name || "").split(",")[0];
        toast.warning("You already have a session at this venue and time", {
          description: [clash.title, when, where].filter(Boolean).join(" · "),
          duration: 15000,
          action: {
            label: "Create anyway",
            onClick: () => {
              sameSlotAcknowledgedRef.current = true;
              onSubmit();
            },
          },
          cancel: {
            label: "Open it",
            onClick: () =>
              navigate({ to: "/sessions/$sessionId", params: { sessionId: clash!.id } }),
          },
        });
        return;
      }
    }

    const createAttemptedAt = new Date().toISOString();
    setSubmitting(true);
    setCreateRefusal(null);
    // A previous attempt must never leak its real id into this attempt's scene.
    setLiveSessionId(null);
    createSucceededRef.current = false;
    setCreateOutcome("submitting");
    armRecoveryTimer();
    const lineupPayload = lineupSavePayload(form.sport_name, form.play_format, createForm.lineup);
    const lineupTeams = lineupPayload
      ? lineupTeamsPayload(createForm.lineup ?? DEFAULT_TEAMS_LINEUP, lineupPayload.team_count)
      : undefined;

    // Build optimistic row used to inject into list caches before the server responds.
    const tempId = `optimistic-${Date.now()}`;
    const optimisticRow: any = {
      id: tempId,
      title: form.title,
      description: form.description || null,
      sport_id: form.sport_id,
      sports: form.sport_name ? { name: form.sport_name, slug: null } : null,
      start_at: new Date(form.start_at).toISOString(),
      end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
      venue_name: form.venue_name || null,
      venue_address: form.venue_address || null,
      venue_type: form.venue_type ?? "outdoor",
      lat: form.lat,
      lng: form.lng,
      capacity: Number(createForm.capacity) || 10,
      // "Split equally" means the host typed the WHOLE bill; the column is
      // per person ("Join cost: MYR 12.00 per person"), so divide here.
      fee_cents: wizardFeeCents(form, Number(createForm.capacity) || 1),
      currency: form.currency,
      visibility: form.visibility,
      access: form.access,
      min_skill: form.min_skill === "any" ? null : form.min_skill,
      gender: form.gender === "men" ? "male" : form.gender === "women" ? "female" : "any",
      play_format: form.play_format ?? null,
      photographer: !!form.photographer,
      sport_settings: sanitizeSportSettings(form.sport_name, form.sport_settings),
      status: "scheduled",
      host_id: null,
      club_id: form.club_id ?? null,
      qr_token: null,
      _optimistic: true,
    };

    // Optimistic injection — nearby list & my-sessions cache
    const touchedKeys: any[] = [];
    qc.getQueryCache()
      .findAll({ queryKey: ["nearby-sessions"] })
      .forEach((q) => {
        const prev = q.state.data as any;
        if (prev?.items) {
          touchedKeys.push({ key: q.queryKey, prev });
          qc.setQueryData(q.queryKey, { ...prev, items: [optimisticRow, ...prev.items] });
        } else if (prev?.pages) {
          touchedKeys.push({ key: q.queryKey, prev });
          const pages = prev.pages.map((p: any, i: number) =>
            i === 0 ? { ...p, items: [optimisticRow, ...(p.items ?? [])] } : p,
          );
          qc.setQueryData(q.queryKey, { ...prev, pages });
        }
      });
    qc.getQueryCache()
      .findAll({ queryKey: ["my-sessions"] })
      .forEach((q) => {
        const prev = q.state.data as any;
        if (prev?.hosting) {
          touchedKeys.push({ key: q.queryKey, prev });
          qc.setQueryData(q.queryKey, { ...prev, hosting: [optimisticRow, ...prev.hosting] });
        }
      });

    // Show cinematic completion immediately while server is in flight.
    setCompletion({ id: tempId, title: form.title });

    try {
      const row: any = await create({
        data: {
          title: form.title,
          description: form.description || null,
          sport_id: form.sport_id,
          club_id: form.club_id ?? null,
          start_at: optimisticRow.start_at,
          end_at: optimisticRow.end_at,
          venue_name: optimisticRow.venue_name,
          venue_address: optimisticRow.venue_address,
          venue_type: optimisticRow.venue_type,
          lat: form.lat,
          lng: form.lng,
          capacity: optimisticRow.capacity,
          fee_cents: optimisticRow.fee_cents,
          split_halves: SPLIT_HALVES_RELEASE_ENABLED ? (form.split_halves ?? null) : null,
          currency: form.currency,
          visibility: form.visibility,
          access: form.access,
          min_skill: form.min_skill === "any" ? null : form.min_skill,
          recurrence_rule: form.recurrence_rule,
          game_template: form.game_template,
          min_games_per_team: form.min_games_per_team,
          include_host: form.include_host,
          gender: form.gender === "men" ? "male" : form.gender === "women" ? "female" : "any",
          play_format: form.play_format ?? null,
          photographer: !!form.photographer,
          sport_settings: sanitizeSportSettings(form.sport_name, form.sport_settings),
          payment_qr_url: optimisticRow.fee_cents === 0 ? null : form.payment_qr_url || null,
          payment_qr_verified: optimisticRow.fee_cents === 0 ? false : !!form.payment_qr_verified,
        },
      });

      // A response without a persisted UUID is not a created session. Never
      // route on it and never call it a failure — the outcome is unknown.
      if (!SESSION_ID_RE.test(String(row?.id ?? ""))) {
        clearRecoveryTimer();
        touchedKeys.forEach(({ key, prev }) => qc.setQueryData(key, prev));
        setCreateOutcome("unknown");
        return;
      }

      // Replace optimistic id with real row in caches & seed the detail cache.
      qc.getQueryCache()
        .findAll({ queryKey: ["nearby-sessions"] })
        .forEach((q) => {
          const cur = q.state.data as any;
          if (cur?.items) {
            qc.setQueryData(q.queryKey, {
              ...cur,
              items: cur.items.map((x: any) =>
                x.id === tempId ? { ...row, sports: optimisticRow.sports } : x,
              ),
            });
          } else if (cur?.pages) {
            qc.setQueryData(q.queryKey, {
              ...cur,
              pages: cur.pages.map((p: any) => ({
                ...p,
                items: (p.items ?? []).map((x: any) =>
                  x.id === tempId ? { ...row, sports: optimisticRow.sports } : x,
                ),
              })),
            });
          }
        });
      qc.setQueryData(["session", row.id], {
        session: { ...row, sports: optimisticRow.sports },
        participants: [],
        host: null,
      });

      // Make the new session chat appear in the Chats tab without a reload,
      // and refresh the Home feed + nearby lists so the new session is shown
      // everywhere the user returns to without a manual pull-to-refresh.
      qc.invalidateQueries({ queryKey: ["chats-overview"] });
      qc.invalidateQueries({ queryKey: ["home-feed"] });
      qc.invalidateQueries({ queryKey: ["nearby-sessions"] });
      qc.invalidateQueries({ queryKey: ["my-sessions-grouped"] });

      setLiveSessionId(row.id);
      setCompletion({
        id: row.id,
        title: form.title,
        seriesCreated: Number(row.series_created) || 0,
        seriesStatus:
          row.series_status === "deferred"
            ? "deferred"
            : row.series_status === "failed"
            ? "failed"
            : row.series_status === "unknown"
              ? "unknown"
              : row.series_status === "created"
                ? "created"
                : row.series_status === "no_additional_occurrences"
                  ? "no_additional_occurrences"
                  : "not_requested",
      });
      clearRecoveryTimer();
      setCreateOutcome("succeeded");
      createSucceededRef.current = true;
      // Only a persisted UUID from the server counts as a host conversion.
      track("host_create_confirmed", { flow: (optimisticRow.fee_cents ?? 0) > 0 ? "paid" : "free", result: "created" });
      clearDraft();

      // FR-011: the lineup is saved after the session exists. A failure here is a soft
      // notice only; the session is already created and must stay that way.
      if (lineupPayload) {
        try {
          const saved: any = await saveLineup({
            data: {
              session_id: row.id,
              ...lineupPayload,
              ...(lineupTeams ? { teams: lineupTeams } : {}),
            },
          });
          if (!saved?.ok) {
            toast.message(t("sessions.lineup.createLineupSoft"));
          } else if (form.include_host) {
            // The host is a player: put them on the team sheet where they chose.
            // Soft failure only — the session and the lineup are already saved.
            const seat = hostSeatFromDraft(
              form.sport_name,
              form.play_format,
              createForm.lineup,
              form.host_team_index,
              form.host_slot_key,
            );
            if (seat) {
              try {
                const claimed: any = await claimLineupSpot({
                  data: {
                    session_id: row.id,
                    team_index: seat.teamIndex,
                    slot: seat.slot,
                  },
                });
                if (!claimed?.ok) {
                  toast.message(t("sessions.create.seat.taken"));
                }
              } catch {
                toast.message(t("sessions.create.seat.taken"));
              }
            }
          }
        } catch {
          toast.message(t("sessions.lineup.createLineupSoft"));
        }
      }

      // FR-012: the WhatsApp group link, saved the same way. It is a group link, so it saves even
      // when the lineup is off. A failure here never fails the create.
      const linkUrl = canonicalWhatsAppGroupInvite(form.lineup?.whatsappUrl);
      if (linkUrl) {
        try {
          const linked: any = await saveLink({ data: { session_id: row.id, url: linkUrl } });
          if (!linked?.ok) {
            toast.message(t("sessions.lineup.createLinkSoft"));
          }
        } catch {
          toast.message(t("sessions.lineup.createLinkSoft"));
        }
      }
    } catch (e: any) {
      clearRecoveryTimer();
      // Rollback optimistic injections
      touchedKeys.forEach(({ key, prev }) => qc.setQueryData(key, prev));
      const msg = normalizeCreateErrorMessage(e?.message, t("sessions.create.err.createFailed"));
      if (!isDefiniteCreateRefusal(msg)) {
        // Read-only reconciliation may find an already-committed session after
        // a response was lost. Never re-run create; never trust title alone.
        try {
          const checked = await checkCommittedCreate({
            data: {
              title: form.title,
              start_at: optimisticRow.start_at,
              attempted_at: createAttemptedAt,
            },
          });
          if (checked?.status === "found" && SESSION_ID_RE.test(checked.id ?? "")) {
            setLiveSessionId(checked.id);
            setCompletion({ id: checked.id, title: form.title });
            setCreateOutcome("succeeded");
            createSucceededRef.current = true;
            // Lost-response recovery found the original committed session; do
            // not retry creation or count an unconfirmed pending attempt.
            track("host_create_confirmed", { flow: (optimisticRow.fee_cents ?? 0) > 0 ? "paid" : "free", result: "reconciled" });
            clearDraft();
            void qc.invalidateQueries({ queryKey: ["my-sessions-grouped"] });
            void qc.invalidateQueries({ queryKey: ["nearby-sessions"] });
            toast.message(t("sessions.create.outcome.foundConfirmed"));
            return;
          }
        } catch {
          // Recovery lookup can fail during the same outage. Keep the original
          // draft and uncertain outcome, do not imply an absent session.
        }
        // Report a privacy-safe diagnostic; no title, venue, payment or QR.
        void reportClientError({
          source: "sessions.create.unconfirmed",
          message: "Session creation response could not be confirmed", // privacy-safe diagnostic code, not UI copy
          route: "/sessions/new",
          context: {
            error_name: typeof e?.name === "string" ? e.name.slice(0, 40) : "unknown",
            server_code: typeof e?.code === "string" ? e.code.slice(0, 32) : "unknown",
            transport: /fetch|network|timeout|abort/i.test(msg) ? "network" : "other",
          },
        });
        setCreateOutcome("unknown");
        return;
      }
      setCreateOutcome("idle");
      setCompletion(null);
      // Every definite refusal is shown in plain language at the Create button.
      // Raw server codes are never rendered.
      const refusal: CreateRefusal = classifyCreateRefusal(msg) ?? { code: "UNMAPPED_REFUSAL" };
      const text = createRefusalText(refusal, t);
      setCreateRefusal({ refusal, text });
      toast.error(
        text,
        refusal.action === "membership"
          ? { action: { label: t("sessions.create.refusal.membershipCta"), onClick: openMembership } }
          : refusal.action === "sign_in"
            ? { action: { label: t("sessions.create.refusal.signInCta"), onClick: openSignIn } }
            : undefined,
      );
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Why this step cannot advance yet, in the words the bar shows under the
   * button. One source for the reason, so the toast and the bar cannot drift,
   * and the button can be disabled WITH its reason instead of looking ready
   * and answering with a toast that disappears.
   */
  const stepBlocker = (s: number): string | null => {
    if (canAdvance(s)) return null;
    return s === 0
      ? !form.sport_id
        ? t("sessions.create.step.err.sport")
        : !form.start_at || !form.end_at || new Date(form.end_at).getTime() <= new Date(form.start_at).getTime()
          ? t("sessions.create.step.err.time")
          : t("sessions.create.step.err.venue")
      : s === 1
        ? t("sessions.create.step.err.format")
        : s === 2
          ? t("sessions.create.step.err.qr")
          : t("sessions.create.step.err.required");
  };

  const next = () => {
    const reason = stepBlocker(step);
    if (reason) {
      toast.error(reason);
      return;
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  /** Return to the pending presentation; the original request stays in flight. */
  const keepWaiting = () => {
    if (createOutcome !== "delayed") return;
    setCreateOutcome("submitting");
    armRecoveryTimer();
  };

  /**
   * Leave the wizard to look at the session list. This is a look, not a
   * verdict: the draft stays, no success/failure is claimed, and nothing is
   * re-submitted.
   */
  const checkMySessions = () => {
    navigate({ to: "/sessions", search: { tab: "mine" } as never });
  };

  const requiresSeriesAcknowledgement =
    completion?.seriesStatus === "failed" ||
    completion?.seriesStatus === "unknown" ||
    completion?.seriesStatus === "no_additional_occurrences";

  const viewCreatedSession = () => {
    if (!completion || !liveSessionId || !SESSION_ID_RE.test(liveSessionId)) return;
    navigate({ to: "/sessions/$sessionId", params: { sessionId: liveSessionId } });
  };

  // R163: Keep synchronous step navigation snappy (0ms cooldown); keep double-tap lock only on async submit.
  const onNext = next;
  const onSubmit = useOnceAction(submit, 1200);

  // Premium motion + a11y polish for step transitions.
  const { reduced } = useMotionPreference();
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    // Move keyboard focus to the new step's heading so screen readers
    // announce the change and tab order restarts at the top of the step.
    // `preventScroll` keeps the sticky header in place.
    const id = window.setTimeout(
      () => {
        stepHeadingRef.current?.focus({ preventScroll: true });
      },
      reduced ? 0 : 220,
    );
    return () => window.clearTimeout(id);
  }, [step, reduced]);

  // Prefetch the session detail route as soon as the wizard is ready to submit.
  useEffect(() => {
    if (step === STEPS.length - 1) {
      router.preloadRoute({ to: "/sessions" }).catch(() => {});
    }
  }, [step, router]);

  return (
    <div data-session-create-wizard className="relative min-h-screen overflow-hidden bg-background pb-[calc(env(safe-area-inset-bottom)+var(--bottom-nav-h)+var(--kb-inset,0px)+7.5rem)]">
      <Outlet />
      {/* Ambient atmosphere */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-[55vh] bg-gradient-to-b blur-3xl opacity-50 transition-opacity duration-700",
          TONE_RING[sportMeta?.tone ?? "emerald"],
        )}
      />
      <FloatingParticles tone={sportMeta?.tone ?? "emerald"} />

      <CompletionScene
        open={!!completion}
        tone="emerald"
        eyebrow={
          createOutcome === "succeeded"
            ? t("sessions.create.outcome.live")
            : createOutcome === "unknown"
              ? t("sessions.create.outcome.notConfirmed")
              : t("sessions.create.outcome.creating")
        }
        title={
          completion
            ? createOutcome === "succeeded"
              ? t("sessions.create.completion.titleOn", { title: completion.title })
              : createOutcome === "unknown"
                ? t("sessions.create.completion.titleChecking", { title: completion.title })
                : t("sessions.create.completion.titleLocking", { title: completion.title })
            : ""
        }
        subtitle={
          createOutcome === "unknown"
            ? t("sessions.create.outcome.unverifiedNoRetry")
            : createOutcome !== "succeeded"
              ? t("sessions.create.outcome.holdingSpot")
              : completion?.seriesStatus === "deferred"
                ? t("sessions.create.outcome.freeRepeatQueued")
                : completion?.seriesStatus === "failed"
                ? t("sessions.create.outcome.seriesPartial")
                : completion?.seriesStatus === "unknown"
                  ? t("sessions.create.outcome.seriesUnknown")
                : completion?.seriesStatus === "no_additional_occurrences"
                  ? t("sessions.create.outcome.noRecurrence")
                  : completion?.seriesCreated
                    ? t("sessions.create.completion.seriesCount", { count: completion.seriesCreated + 1 })
                    : tagline || t("sessions.create.outcome.lockedIn")
        }
        icon={createOutcome === "unknown" ? AlertTriangle : Flame}
        calm={createOutcome === "unknown"}
        autoCloseMs={requiresSeriesAcknowledgement ? undefined : 1700}
        // The scene opens on the optimistic row so the CTA feels instant, but it
        // must not dismiss — and therefore must not navigate — until the server
        // has returned the real session id.
        pending={createOutcome !== "succeeded" && createOutcome !== "idle"}
        pendingLabel={
          createOutcome === "delayed"
            ? t("sessions.create.outcome.stillCreating")
            : createOutcome === "submitting"
              ? t("sessions.create.outcome.securingPitch")
              : undefined
        }
        onDone={viewCreatedSession}
      >
        {completion && (createOutcome === "delayed" || createOutcome === "unknown") && (
          <div
            data-testid="session-create-recovery"
            className="rounded-2xl border border-white/10 bg-white/5 p-4 text-left"
          >
            <p className="text-sm font-semibold text-pearl">
              {createOutcome === "delayed"
                ? t("sessions.create.outcome.stillCreating")
                : t("sessions.create.outcome.couldNotConfirm")}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-mist">
              {createOutcome === "delayed"
                ? t("sessions.create.outcome.takingLong")
                : t("sessions.create.outcome.unverifiedKeep")}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {createOutcome === "delayed" && (
                <PremiumButton variant="primary" size="lg" onClick={keepWaiting}>
                  {t("sessions.create.completion.keepWaiting")}
                </PremiumButton>
              )}
              <PremiumButton variant="ghost" size="lg" onClick={checkMySessions}>
                Check my sessions
              </PremiumButton>
            </div>
          </div>
        )}
        {completion && createOutcome === "succeeded" && requiresSeriesAcknowledgement && (
          <PremiumButton variant="primary" size="lg" onClick={viewCreatedSession}>
            View session
          </PremiumButton>
        )}
      </CompletionScene>

      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border/60 bg-background/80 px-5 py-3 backdrop-blur-xl">
        <BackButton fallbackTo="/sessions" />
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            {t("sessions.create.steps.counter", { n: step + 1, total: STEPS.length })}
          </p>
          <h1
            ref={stepHeadingRef}
            tabIndex={-1}
            aria-live="polite"
            className="font-display text-lg font-bold text-pearl outline-none"
          >
            {stepLabel(STEPS[step])}
          </h1>
        </div>
        {sportMeta && (
          <motion.span
            key={sportMeta.name}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="grid h-9 w-9 place-items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 text-lg shadow-emerald-soft"
            aria-hidden
          >
            {sportMeta.emoji}
          </motion.span>
        )}
      </header>

      <nav aria-label={t("sessions.create.progress.aria")} className="mx-5 mt-4">
        <ol className="relative flex items-start justify-between gap-1">
          {STEPS.map((stepId, i) => {
            const Icon = STEP_ICONS[i];
            const isCurrent = i === step;
            const isComplete = i < step && canAdvance(i);
            const isInvalidPast = i < step && !canAdvance(i);
            const isUpcoming = i > step;
            const reachedLine = i < step;
            return (
              <li
                key={stepId}
                className="relative flex flex-1 flex-col items-center"
                aria-current={isCurrent ? "step" : undefined}
              >
                {/* connector to next */}
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-1/2 top-4 h-0.5 w-full transition-colors duration-500",
                      reachedLine ? "bg-gradient-emerald" : "bg-border/60",
                    )}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    // allow jumping back to any prior step; forward only if path is valid
                    if (i <= step) setStep(i);
                  }}
                  disabled={i > step}
                  className={cn(
                    "relative z-10 grid h-8 w-8 place-items-center rounded-full border text-[11px] font-bold transition-all duration-300",
                    isComplete &&
                      "border-emerald-core/60 bg-emerald-core/20 text-emerald-glow shadow-[0_0_14px_-4px_rgba(16,185,129,0.55)]",
                    isInvalidPast && "border-amber-400/60 bg-amber-400/15 text-amber-300",
                    isCurrent &&
                      "border-emerald-glow bg-background text-emerald-glow shadow-[0_0_0_3px_rgba(16,185,129,0.18),0_0_18px_-4px_rgba(16,185,129,0.65)] scale-110",
                    isUpcoming && "border-border/70 bg-card/60 text-mist",
                  )}
                  aria-label={t("sessions.create.stepAria.template", {
                    step: stepLabel(stepId),
                    state: isComplete
                      ? t("sessions.create.stepAria.completed")
                      : isInvalidPast
                        ? t("sessions.create.progress.needsAttention")
                        : isCurrent
                          ? t("sessions.create.progress.currentStep")
                          : t("sessions.create.stepAria.upcoming"),
                  })}
                >
                  {isComplete ? (
                    <Check className="h-4 w-4" strokeWidth={3} />
                  ) : isInvalidPast ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </button>
                <p
                  className={cn(
                    "mt-2 text-center text-[9px] font-bold uppercase tracking-[0.16em] transition-colors",
                    isCurrent && "text-emerald-glow",
                    isComplete && "text-pearl",
                    isInvalidPast && "text-amber-300",
                    isUpcoming && "text-mist",
                  )}
                >
                  {stepLabel(stepId)}
                </p>
              </li>
            );
          })}
        </ol>
      </nav>

      {draftRestored && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2"
        >
          <DiamondIcon className="h-3.5 w-3.5 shrink-0" still />
          <p className="flex-1 text-[11px] text-pearl">
            Picked up where you left off — your draft is restored.
          </p>
          <button
            type="button"
            onClick={discardDraft}
            className="min-h-6 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
          >
            Discard
          </button>
        </motion.div>
      )}

      {reuseStatus !== "idle" && (
        <div
          data-testid="session-reuse-status"
          role={reuseStatus === "error" ? "alert" : "status"}
          className="relative z-10 mx-5 mt-3 rounded-xl border border-emerald-core/30 bg-card p-3 text-xs text-pearl"
        >
          {reuseStatus === "loading" && t("sessions.create.rehost.loading")}
          {reuseStatus === "error" && (
            <>
              <span>{t("sessions.create.rehost.loadFailed")}</span>
              <button type="button" className="ml-3 min-h-11 font-semibold text-emerald-glow underline" onClick={() => setReuseRetry((n) => n + 1)}>
                {t("sessions.create.rehost.retry")}
              </button>
            </>
          )}
          {reuseStatus === "ready" && (
            <div className="space-y-3">
              <p className="font-bold text-emerald-glow">{t("sessions.create.rehost.title")}</p>
              <p>{t("sessions.create.rehost.body")}</p>
              {form.fee_mode !== "free" && (
                <>
                  <p className="font-semibold">{t("sessions.create.rehost.qrLabel")}</p>
                  {reuseOriginalQr ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label={t("sessions.create.rehost.qrAria")}>
                      <button type="button" aria-pressed={form.payment_qr_url === reuseOriginalQr}
                        className={cn("min-h-11 rounded-xl border px-3 text-left font-semibold", form.payment_qr_url === reuseOriginalQr ? "border-emerald-glow text-emerald-glow" : "border-border text-mist")}
                        onClick={() => update({ payment_qr_url: reuseOriginalQr, payment_qr_verified: true })}
                      >
                        {t("sessions.create.rehost.keepQr")}
                      </button>
                      <button type="button" aria-pressed={!form.payment_qr_url}
                        className={cn("min-h-11 rounded-xl border px-3 text-left font-semibold", !form.payment_qr_url ? "border-emerald-glow text-emerald-glow" : "border-border text-mist")}
                        onClick={() => { update({ payment_qr_url: null, payment_qr_verified: false }); setStep(3); }}
                      >
                        {t("sessions.create.rehost.uploadNewQr")}
                      </button>
                    </div>
                  ) : (
                    <p role="status" className="text-amber-200">{t("sessions.create.rehost.qrMissing")}</p>
                  )}
                </>
              )}
              <button
                type="button"
                disabled={![0, 1, 2, 3].every((index) => canAdvance(index))}
                className="min-h-11 w-full rounded-xl border border-emerald-core/50 bg-emerald-core/20 px-3 font-bold text-emerald-glow disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => setStep(STEPS.length - 1)}
              >
                {t("sessions.create.rehost.reviewCta")}
              </button>
              <p className="text-mist">{t("sessions.create.rehost.reviewNote")}</p>
            </div>
          )}
        </div>
      )}

      <div className="relative z-10 px-5 pt-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={step}
            // Disable enter/exit motion entirely under reduced-motion so
            // there is no flash, slide, or fade — content just appears.
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={reduced ? undefined : { opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            aria-labelledby={undefined}
            className={cn(
              // Consistent dark glass shell shared across every step so
              // Basics / Format / Sport / Community / Review feel like
              // one unified surface instead of five separate screens.
              "relative space-y-5 rounded-3xl border border-border/70 bg-card/55 p-4 backdrop-blur-xl",
              "shadow-[0_24px_60px_-40px_rgba(0,0,0,0.65)]",
            )}
          >
            {/* Soft emerald edge glow — steady under reduced-motion. */}
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute -inset-px rounded-3xl bg-gradient-to-br from-emerald-core/15 via-transparent to-transparent",
                reduced ? "opacity-40" : "opacity-60",
              )}
            />
            <div className="relative space-y-5">
              {step === 0 && (
                <BasicsStep
                  form={form}
                  update={update}
                  sports={sports ?? []}
                  sportMeta={sportMeta}
                />
              )}
              {step === 1 && <FormatStep form={form} update={update} sportMeta={sportMeta} splitHalvesHostingAllowed={splitHalvesHostingAllowed} />}
              {step === 2 && <SportStep form={form} update={update} />}
              {step === 3 && (
                <CommunityStep form={form} update={update} clubs={manageableClubs} />
              )}
              {step === 4 && (
                <ReviewStep
                  form={form}
                  sportMeta={sportMeta}
                  tagline={tagline}
                  liveSessionId={liveSessionId}
                />
              )}
            </div>
          </motion.section>
        </AnimatePresence>
      </div>

      {/* MEM-5 — Host limit nudge (free user at 2 active sessions) */}
      <div className="px-4">
        <HostLimitNudge />
      </div>

      {/* Sticky bottom action bar */}
      <StickyActionBar data-create-session-next-bar innerClassName="flex-wrap">
        {/* Never a silent disabled button: the reason sits above it, always visible. */}
        {stepBlocker(step) && (
          <p
            data-testid="session-create-next-reason"
            className="basis-full text-[11px] font-semibold leading-snug text-amber-200"
          >
            {stepBlocker(step)}
          </p>
        )}
        {createRefusal && (
          <div
            role="alert"
            data-testid="session-create-refusal"
            data-refusal-code={createRefusal.refusal.code}
            className="basis-full rounded-2xl border border-[var(--banner-warning-border)] bg-[var(--banner-warning-bg)] p-3 text-[var(--banner-warning-fg)]"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                  <AlertTriangle aria-hidden className="h-3.5 w-3.5 shrink-0" />
                  <span>{t("sessions.create.refusal.title")}</span>
                </p>
                <p className="mt-1 text-sm leading-snug">{createRefusal.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateRefusal(null)}
                className="-mr-1 -mt-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-semibold underline underline-offset-2"
              >
                {t("sessions.create.refusal.dismiss")}
              </button>
            </div>
            {createRefusal.refusal.action && (
              <button
                type="button"
                onClick={createRefusal.refusal.action === "membership" ? openMembership : openSignIn}
                className="mt-2 inline-flex min-h-11 items-center rounded-full border border-current px-4 text-sm font-semibold"
              >
                {createRefusal.refusal.action === "membership"
                  ? t("sessions.create.refusal.membershipCta")
                  : t("sessions.create.refusal.signInCta")}
              </button>
            )}
          </div>
        )}
        {step > 0 && (
          <PremiumButton variant="ghost" size="lg" onClick={back} className="flex-1">
            <ArrowLeft className="h-4 w-4" /> {t("sessions.create.nav.back")}
          </PremiumButton>
        )}
        {step < STEPS.length - 1 ? (
          <PremiumButton
            variant="primary"
            size="lg"
            onClick={onNext}
            disabled={!!stepBlocker(step)}
            className="flex-[2]"
          >
            {t("sessions.create.nav.next")} <ArrowRight className="h-4 w-4" />
          </PremiumButton>
        ) : (
          <PremiumButton
            variant="primary"
            size="lg"
            loading={submitting}
            onClick={onSubmit}
            className="flex-[2]"
          >
            <DiamondIcon className="h-4 w-4" still /> {t("sessions.create.nav.create")}
          </PremiumButton>
        )}
      </StickyActionBar>
    </div>
  );
}

/* ───────────────────────── Step 1 — Basics (sport + when + venue) ───── */
function BasicsStep({
  form,
  update,
  sports,
  sportMeta,
}: {
  form: any;
  update: (p: any) => void;
  sports: { id: string; name: string; slug?: string | null }[];
  sportMeta: ReturnType<typeof getSportMeta>;
}) {
  const { t } = useI18n();
  const titleSuggestions = sportMeta?.titleSeeds ?? [];
  // Cloudflare SSR runs in UTC, but datetime-local uses the visitor's wall
  // clock. An SSR-calculated min was 8 hours behind in Malaysia. Keep SSR and
  // initial hydration identical, then set the real device-local minimum.
  const [clientLocalMin, setClientLocalMin] = useState("");
  useEffect(() => {
    setClientLocalMin(toLocalInput(new Date()));
  }, []);
  const refreshLocalMin = () => setClientLocalMin(toLocalInput(new Date()));
  return (
    <div className="space-y-5">
      <Field label={t("sessions.create.title.label")} hint={t("sessions.create.title.helper")}>
        <input
          value={form.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder={
            sportMeta ? t("sessions.create.title.eg", { seed: sportMeta.titleSeeds[0] }) : t("sessions.create.title.placeholder")
          }
          className="premium-input"
          aria-label={t("sessions.create.title.label")}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-white/80">
            <input
              type="checkbox"
              checked={!!form.title_locked}
              onChange={(e) => update({ title_locked: e.target.checked })}
              className="h-3 w-3 accent-emerald-400"
              aria-label={t("sessions.create.title.lockAria")}
            />
            {t("sessions.create.title.lock")}
          </label>
          {form.title_locked ? (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200"
            >
              <Lock aria-hidden className="h-3 w-3" />
              {t("sessions.create.title.lockedNote")}
            </span>
          ) : form.title_prev != null && form.title_prev !== form.title ? (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-mist"
            >
              <Sparkles aria-hidden className="h-3 w-3" />
              {t("sessions.create.title.autoNote")}
            </span>
          ) : null}
          {form.title_prev != null && form.title_prev !== form.title && (
            <button
              type="button"
              onClick={() => update({ title: form.title_prev, title_prev: null })}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-400/20"
              aria-label={t("sessions.create.title.undoAria")}
            >
              <RefreshCw aria-hidden className="h-3 w-3" />
              {t("sessions.create.title.undo")}
            </button>
          )}
        </div>

        {titleSuggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {titleSuggestions.map((seed) => {
              const label = alignSeedToDate(seed, form.start_at);
              return (
                <button
                  key={seed}
                  type="button"
                  onClick={() => update({ title: label })}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-core/25 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-glow transition hover:bg-emerald-core/20"
                >
                  <DiamondIcon className="h-3 w-3" still /> {label}
                </button>
              );
            })}
          </div>
        )}
      </Field>

      <Field label={t("sessions.create.sport.label")} hint={t("sessions.create.sport.helper")}>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {sports.map((s) => {
            const meta = SPORT_META[s.name];
            const active = form.sport_id === s.id;
            return (
              <motion.button
                key={s.id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => update({ sport_id: s.id, sport_name: s.name })}
                className={cn(
                  "group relative flex aspect-square flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border bg-card p-2 transition-all duration-300",
                  active
                    ? "border-emerald-core/70 shadow-emerald-soft"
                    : "border-border hover:border-emerald-core/30",
                )}
              >
                <div
                  className={cn(
                    "absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-500",
                    TONE_RING[meta?.tone ?? "emerald"],
                    active && "opacity-100",
                  )}
                />
                {active && (
                  <motion.span
                    layoutId="sport-ring"
                    className="absolute inset-0 rounded-2xl ring-2 ring-emerald-glow/60"
                  />
                )}
                <motion.span
                  animate={active ? { rotate: [0, -8, 6, 0], scale: [1, 1.15, 1] } : {}}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="relative text-2xl"
                  aria-hidden
                >
                  {meta?.emoji ?? "🏆"}
                </motion.span>
                <span
                  className={cn(
                    "relative min-w-0 max-w-full text-center text-[9.5px] font-bold uppercase tracking-[0.05em] leading-tight [overflow-wrap:anywhere]",
                    active ? "text-pearl" : "text-mist",
                  )}
                >
                  {sportDisplayName(t, s.name)}
                </span>
                {active && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-emerald-core text-[8px] text-onyx"
                  >
                    <Check className="h-3 w-3" />
                  </motion.span>
                )}
              </motion.button>
            );
          })}
        </div>
      </Field>

      <Field label={t("sessions.create.desc.label")} hint={t("sessions.create.desc.helper")}>
        <textarea
          rows={3}
          value={form.description}
          onChange={(e) => update({ description: e.target.value })}
          placeholder={t("sessions.create.desc.placeholder")}
          className="premium-input resize-none"
        />
      </Field>

      {/* R163: Fast 1-click PC & mobile date/time/duration preset chips */}
      <div className="space-y-2 rounded-2xl border border-border bg-card/60 p-3" data-testid="wizard-quick-datetime">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
          {t("sessions.create.quickSchedule.label")}
        </p>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Any time can be entered - pick a chip for speed, or type the time in the field above.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: t("sessions.create.date.today"), days: 0 },
            { label: t("sessions.create.date.tomorrow"), days: 1 },
            { label: t("sessions.create.quickSchedule.plus2"), days: 2 },
            { label: t("sessions.create.date.thisSat"), days: (6 - new Date().getDay() + 7) % 7 || 7 },
            { label: t("sessions.create.date.thisSun"), days: (7 - new Date().getDay()) % 7 || 7 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() + preset.days);
                const base = form.start_at ? new Date(form.start_at) : null;
                const hh = base && Number.isFinite(base.getTime()) ? base.getHours() : 21;
                const mm = base && Number.isFinite(base.getTime()) ? base.getMinutes() : 0;
                d.setHours(hh, mm, 0, 0);
                const durMs =
                  form.start_at && form.end_at && new Date(form.end_at).getTime() > new Date(form.start_at).getTime()
                    ? new Date(form.end_at).getTime() - new Date(form.start_at).getTime()
                    : (sportMeta?.defaultDurationMin ?? 90) * 60_000;
                const end = new Date(d.getTime() + durMs);
                const pad = (n: number) => String(n).padStart(2, "0");
                const fmt = (dt: Date) =>
                  `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
                update({ start_at: fmt(d), end_at: fmt(end) });
              }}
              className="min-h-9 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground hover:border-emerald-400/60"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            // A host on a phone should not have to reach the native picker to
            // book a morning or an afternoon game.
            { label: "8:00 AM", h: 8, m: 0 },
            { label: "2:00 PM", h: 14, m: 0 },
            { label: "6:00 PM", h: 18, m: 0 },
            { label: "8:00 PM", h: 20, m: 0 },
            { label: "8:30 PM", h: 20, m: 30 },
            { label: "9:00 PM", h: 21, m: 0 },
            { label: "9:30 PM", h: 21, m: 30 },
            { label: "10:00 PM", h: 22, m: 0 },
          ].map((slot) => (
            <button
              key={slot.label}
              type="button"
              onClick={() => {
                const d = form.start_at ? new Date(form.start_at) : new Date();
                if (!Number.isFinite(d.getTime())) d.setTime(Date.now());
                d.setHours(slot.h, slot.m, 0, 0);
                const durMs = (sportMeta?.defaultDurationMin ?? 90) * 60_000;
                const end = new Date(d.getTime() + durMs);
                const pad = (n: number) => String(n).padStart(2, "0");
                const fmt = (dt: Date) =>
                  `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
                update({ start_at: fmt(d), end_at: fmt(end) });
              }}
              className="min-h-9 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-ink hover:bg-emerald-500/20"
            >
              {slot.label}
            </button>
          ))}
          {[60, 90, 120].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => {
                if (!form.start_at) return;
                const start = new Date(form.start_at);
                if (!Number.isFinite(start.getTime())) return;
                const end = new Date(start.getTime() + mins * 60_000);
                const pad = (n: number) => String(n).padStart(2, "0");
                const fmt = (dt: Date) =>
                  `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
                update({ end_at: fmt(end) });
              }}
              className="min-h-9 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {mins}m
            </button>
          ))}
        </div>
      </div>

      {/* Keep native calendar/time pickers full-width on phones. Two cramped
          datetime-local fields side by side clipped the date at 493px. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="wizard-date-fields">
        <Field label={t("sessions.create.start.label")} hint={t("sessions.create.start.helper")}>
          <input
            aria-label={t("sessions.create.start.aria")}
            type="datetime-local"
            required
            value={form.start_at}
            min={clientLocalMin}
            onFocus={refreshLocalMin}
            onChange={(e) => update({ start_at: e.target.value })}
            className="premium-input block min-h-12 w-full min-w-0 text-base"
          />
        </Field>
        <Field label={t("sessions.create.end.label")} hint={t("sessions.create.end.helper")}>
          <input
            aria-label={t("sessions.create.end.aria")}
            type="datetime-local"
            required
            value={form.end_at}
            min={form.start_at && form.start_at > clientLocalMin ? form.start_at : clientLocalMin}
            onFocus={refreshLocalMin}
            onChange={(e) => update({ end_at: e.target.value })}
            className="premium-input block min-h-12 w-full min-w-0 text-base"
          />
        </Field>
      </div>
      {form.start_at && form.end_at &&
        new Date(form.end_at).getTime() <= new Date(form.start_at).getTime() && (
          <p role="alert" className="text-xs font-medium text-amber-200">
            {t("wiz.endBeforeStart")}
          </p>
        )}
      <p className="text-[11px] text-mist">
        {t("wiz.timezoneNote")}
      </p>
      {sportMeta && (
        <p className="flex items-center gap-1.5 text-[11px] text-mist">
          <DiamondIcon className="h-3 w-3" still />
          {t("wiz.autoDuration", { min: sportMeta.defaultDurationMin, sport: sportDisplayName(t, sportMeta.name) })}
        </p>
      )}

      {/* Venue picker lives inside Basics so a session is anchored to a place from step 1 */}
      <div className="pt-1">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">{t("wiz.venue")}</p>
        <VenueStep form={form} update={update} sports={sports} />
      </div>
    </div>
  );
}

/* ───────────────────────── Venue (sub-component of Basics) ───────────── */
function VenueStep({
  form,
  update,
  sports,
}: {
  form: any;
  update: (p: any) => void;
  sports: { id: string; name: string; slug?: string | null }[];
}) {
  const { t } = useI18n();
  const sportRow = sports.find((s) => s.id === form.sport_id) ?? null;
  const sportSlug =
    sportRow?.slug ?? sportRow?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ?? null;
  const sportLabel = sportRow?.name ?? form.sport_name ?? null;
  const sportEmoji = getSportMeta(sportLabel)?.emoji ?? null;
  const barakah = useApp((s) => s.barakah);
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || geo) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { maximumAge: 5 * 60 * 1000, timeout: 4000 },
    );
  }, [geo]);

  useEffect(() => {
    if (!form.venue_id || !sportSlug) return;
    const compatible = isVenueCompatibleWithSport(
      { sport_slugs: form.venue_sport_slugs ?? [] },
      sportSlug,
    );
    if (!compatible) {
      update({
        venue_id: null,
        venue_name: "",
        venue_address: "",
        venue_city: null,
        venue_sport_slugs: [],
        lat: null,
        lng: null,
      });
      toast.message(t("sessions.create.venue.cleared", { sport: sportLabel ?? t("sessions.create.venue.generic") }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sportSlug]);

  if (!form.sport_id) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/40 p-4 text-center text-[11px] text-mist">
        {t("sessions.create.venue.sportFirst")}
      </div>
    );
  }

  return (
    <SessionVenueField
      sportId={form.sport_id}
      sportSlug={sportSlug}
      sportLabel={sportLabel}
      value={{
        venue_id: form.venue_id,
        venue_name: form.venue_name,
        venue_address: form.venue_address,
        venue_city: form.venue_city,
        venue_sport_slugs: form.venue_sport_slugs,
        lat: form.lat,
        lng: form.lng,
        venue_type: form.venue_type,
      }}
      onChange={(v) =>
        update({
          venue_id: v.venue_id,
          venue_name: v.venue_name,
          venue_address: v.venue_address,
          venue_city: v.venue_city,
          venue_sport_slugs: v.venue_sport_slugs ?? [],
          lat: v.lat,
          lng: v.lng,
          venue_type: v.venue_type,
        })
      }
    />
  );
}

/* ───────────────────────── Step 2 — Format (universal shell, sport-aware) ─ */
function FormatStep({
  form,
  update,
  sportMeta,
  splitHalvesHostingAllowed = false,
}: {
  form: any;
  update: (p: any) => void;
  sportMeta: ReturnType<typeof getSportMeta>;
  splitHalvesHostingAllowed?: boolean;
}) {
  const { t } = useI18n();
  const [min, max] = sportMeta?.capacityRange ?? [2, 200];
  const tooFew = sportMeta && form.capacity < min;
  const tooMany = sportMeta && form.capacity > max;
  const isFootballish = form.sport_name === "Football" || form.sport_name === "Futsal";
  const lineupManagesCapacity =
    form.lineup?.enabled === true &&
    lineupSportSupported(form.sport_name) &&
    !!resolveTeamsLineup(form.sport_name, form.play_format, form.lineup);

  return (
    <div className="space-y-5">
      <Field
        label={t("sessions.create.capacity.label")}
        hint={
          lineupManagesCapacity
            ? t("sessions.create.capacity.autoNote")
            : sportMeta
              ? t("sessions.create.capacity.recommended", { capacity: sportMeta.recommendedCapacity })
              : undefined
        }
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
          <button
            type="button"
            aria-label={t("sessions.create.capacity.decreaseAria")}
            disabled={lineupManagesCapacity}
            onClick={() => update({ capacity: Math.max(2, Number(form.capacity) - 1) })}
            className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-background text-pearl transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>
          <div className="flex flex-1 flex-col items-center">
            <motion.span
              key={form.capacity}
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="font-display text-3xl font-bold text-pearl"
            >
              {form.capacity}
            </motion.span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              <Users className="mr-1 inline h-3 w-3" /> {t("sessions.create.capacity.players")}
            </span>
          </div>
          <button
            type="button"
            aria-label={t("sessions.create.capacity.increaseAria")}
            disabled={lineupManagesCapacity}
            onClick={() => update({ capacity: Math.min(200, Number(form.capacity) + 1) })}
            className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-background text-pearl transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {(tooFew || tooMany) && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-300/80">
            <AlertTriangle aria-hidden className="mt-px h-3 w-3 shrink-0" />
            <span>
              {tooFew
                ? t("sessions.create.capacity.mostNeed", { sport: sportMeta!.name, min })
                : t("sessions.create.capacity.capped", { sport: sportMeta!.name, max })}
            </span>
          </p>
        )}
      </Field>

      {isFootballish && (
        <Field
          label={t("sessions.create.format.label")}
          hint={
            form.sport_name === "Football"
              ? t("sessions.create.format.helperField")
              : t("sessions.create.format.helperFutsal")
          }
        >
          <div className="grid grid-cols-4 gap-1.5">
            {(form.sport_name === "Football"
              ? ["5v5", "7v7", "9v9", "11v11"]
              : ["4v4", "5v5", "6v6"]
            ).map((f) => (
              <Pill
                key={f}
                active={form.play_format === f}
                onClick={() => update({ play_format: f })}
              >
                {f}
              </Pill>
            ))}
          </div>
          {!form.play_format && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-300/80">
              <AlertTriangle aria-hidden className="mt-px h-3 w-3 shrink-0" />
              <span>Choose a play format to continue.</span>
            </p>
          )}
        </Field>
      )}

      {SPLIT_HALVES_RELEASE_ENABLED && isFootballish && splitHalvesHostingAllowed && (
        <>
        <SplitHalvesHostSetup
          sportName={form.sport_name}
          value={form.split_halves ?? null}
          onChange={(config) =>
            update(
              config && !form.split_halves
                ? {
                    split_halves: config,
                    // Existing flat-fee QR was never checked for an embedded
                    // amount. Re-upload one static QR when opting in.
                    payment_qr_url: null,
                    payment_qr_verified: false,
                  }
                : { split_halves: config },
            )
          }
        />
        {(() => {
          // F62: say it here, next to the packages, instead of leaving a disabled Next with no
          // reason. Same sentence the server refuses with.
          const conflict = form.split_halves
            ? splitHalvesSegmentsExceedWindow(
                form.split_halves,
                sessionWindowMinutes(form.start_at, form.end_at),
              )
            : null;
          if (!conflict) return null;
          return (
            <p role="alert" className="flex items-start gap-1.5 text-[11px] text-amber-300/80">
              <AlertTriangle aria-hidden className="mt-px h-3 w-3 shrink-0" />
              <span>{conflict}</span>
            </p>
          );
        })()}
        </>
      )}

      <TeamsLineupStep
        sportName={form.sport_name}
        playFormat={form.play_format}
        capacity={Number(form.capacity) || 0}
        value={form.lineup ?? DEFAULT_TEAMS_LINEUP}
        onChange={(lineup) => update({ lineup })}
      />

      <Field label={t("sessions.create.template.label")} hint={t("sessions.create.template.helper")}>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {[
            { v: "casual", l: "Casual" },
            { v: "king_stay", l: "King Stay" },
            { v: "league", l: "League" },
            { v: "mini_playoff", l: "Mini Playoff" },
          ].map((t) => (
            <Pill
              key={t.v}
              active={form.game_template === t.v}
              onClick={() => update({ game_template: form.game_template === t.v ? null : t.v })}
            >
              {t.l}
            </Pill>
          ))}
        </div>
      </Field>

      {form.game_template &&
        (() => {
          const n = Number(form.min_games_per_team);
          const invalid =
            form.min_games_per_team == null || !Number.isInteger(n) || n < 1 || n > 50;
          return (
            <Field
              label={t("sessions.create.minGames.label")}
              hint={t("sessions.create.minGames.helper")}
              error={invalid ? t("sessions.create.minGames.err") : null}
            >
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
                <button
                  type="button"
                  onClick={() =>
                    update({
                      min_games_per_team: Math.max(1, (Number(form.min_games_per_team) || 2) - 1),
                    })
                  }
                  className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-background text-pearl transition active:scale-90"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  inputMode="numeric"
                  value={form.min_games_per_team ?? ""}
                  placeholder="2"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") return update({ min_games_per_team: null });
                    const parsed = parseInt(v, 10);
                    if (Number.isNaN(parsed)) return;
                    update({ min_games_per_team: Math.max(1, Math.min(50, parsed)) });
                  }}
                  className="w-20 bg-transparent text-center font-display text-2xl font-bold text-pearl outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    update({
                      min_games_per_team: Math.min(50, (Number(form.min_games_per_team) || 1) + 1),
                    })
                  }
                  className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-background text-pearl transition active:scale-90"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </Field>
          );
        })()}

      <Field
        label={t("sessions.create.players.label")}
        hint={
          form.include_host
            ? `Host counts as 1. Total spots: ${form.capacity}`
            : `Host is excluded. Total with host: ${Number(form.capacity) + 1}`
        }
      >
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={form.include_host} onClick={() => update({ include_host: true })}>
            Include host
          </Pill>
          <Pill active={!form.include_host} onClick={() => update({ include_host: false })}>
            Exclude host
          </Pill>
        </div>

        {(() => {
          const lineup = form.lineup ?? DEFAULT_TEAMS_LINEUP;
          if (!form.include_host) return null;
          const seat = hostSeatFromDraft(
            form.sport_name,
            form.play_format,
            lineup,
            form.host_team_index,
            form.host_slot_key,
          );
          if (!seat) return null;
          const formation = resolveTeamsLineup(form.sport_name, form.play_format, lineup);
          const slots = hostSeatSlotOptions(formation);
          if (!slots.length) return null;
          return (
            <HostSeatPicker
              teamCount={Math.max(2, Math.min(4, Number(lineup.teamCount) || 2))}
              teamNames={lineup.teamNames}
              slots={slots}
              teamIndex={seat.teamIndex}
              slotKey={seat.slot}
              onChange={(next) =>
                update({ host_team_index: next.teamIndex, host_slot_key: next.slotKey })
              }
            />
          );
        })()}
      </Field>
    </div>
  );
}

/* ───────────────────────── Step 3 — Sport-specific settings ─────────── */
function SportStep({ form, update }: { form: any; update: (p: any) => void }) {
  const { t } = useI18n();
  if (!form.sport_name) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-[12px] text-mist">
        {t("sessions.create.sport.emptyPrompt")}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <SportSettingsPanel
        sportName={form.sport_name}
        value={form.sport_settings ?? {}}
        onChange={(next) => update({ sport_settings: next })}
      />
      <p className="px-1 text-[11px] leading-relaxed text-mist">
        These choices shape your session's character — surface, intensity, extras and sport-specific
        touches. Universal access &amp; payment settings live in the next step.
      </p>
    </div>
  );
}

/* ───────────────────────── Step 4 — Community &amp; Access ──────────── */
/**
 * What "split equally" resolves to, shown before the host commits to it.
 *
 * The stored fee is per person, so the division happens at creation and the
 * host should see the number their players will actually be charged - plus the
 * few sen of rounding, because a host who collects RM 100.02 on a RM 100 bill
 * should read that here rather than discover it on the night.
 */
function SplitPreview({ form }: { form: any }) {
  const { t } = useI18n();
  const b = splitBreakdown(Number(form.fee_cents) || 0, Number(form.capacity) || 1);
  if (b.totalCents <= 0) return null;
  const money = (c: number) => `${form.currency} ${(c / 100).toFixed(2)}`;
  return (
    <p className="mt-2 rounded-xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-core">
      {t("sessions.create.split.previewLine", { total: money(b.totalCents), heads: b.heads })}{" "}
      <strong className="font-bold">{t("sessions.create.split.perPlayer", { amount: money(b.perHeadCents) })}</strong>.
      {b.roundingCents > 0 && (
        <span className="text-muted-foreground">
          {" "}
          {t("sessions.create.split.roundingNote", { amount: money(b.collectedCents) })}
        </span>
      )}
    </p>
  );
}

function CommunityStep({
  form,
  update,
  clubs,
}: {
  form: any;
  update: (p: any) => void;
  clubs: { id: string; name: string }[];
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      {/* A session that belongs to a club is the whole point of a club: it
          shows on the club's page, its members are notified, and the session
          links back. Only clubs this host owns or admins are offered, because
          the server refuses any other club id outright. */}
      {clubs.length > 0 ? (
        <Field
          label={t("sessions.create.club.label")}
          asGroup
          hint={form.club_id ? t("sessions.create.club.hint") : t("sessions.create.club.none")}
        >
          <div className="flex flex-wrap gap-1.5">
            <Pill active={!form.club_id} onClick={() => update({ club_id: null })}>
              {t("sessions.create.club.none")}
            </Pill>
            {clubs.map((c) => (
              <Pill
                key={c.id}
                active={form.club_id === c.id}
                onClick={() => update({ club_id: c.id })}
              >
                {c.name}
              </Pill>
            ))}
          </div>
        </Field>
      ) : null}
      <Field
        label={t("sessions.create.photographer.label")}
        asGroup
        hint={
          form.photographer
            ? t("sessions.create.photographer.yes")
            : t("sessions.create.photographer.no")
        }
      >
        <div className="grid grid-cols-2 gap-1.5">
          <Pill
            active={form.photographer}
            onClick={() => update({ photographer: true })}
            icon={<Camera className="h-3.5 w-3.5" />}
          >
            Yes
          </Pill>
          <Pill active={!form.photographer} onClick={() => update({ photographer: false })}>
            No
          </Pill>
        </div>
      </Field>

      <Field label={SPLIT_HALVES_RELEASE_ENABLED && form.split_halves ? t("sessions.create.pricing.splitPackage") : t("sessions.create.pricing.feeLabel")} asGroup>
        {SPLIT_HALVES_RELEASE_ENABLED && form.split_halves ? (
          <div className="space-y-3 rounded-xl border border-emerald-core/35 bg-emerald-core/5 p-3">
            <p className="text-xs font-bold text-pearl">Pay as you play</p>
            <p className="text-xs text-mist">{splitHalvesPriceSummary(form.split_halves)}</p>
            <div data-testid="split-halves-fee-tier-review" role="list" aria-label={t("sessions.create.pricing.packagePrices")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {form.split_halves.tiers.map((tier: SplitHalvesConfig["tiers"][number]) => (
                <div key={tier.halves} role="listitem" className="cursor-default rounded-xl border border-emerald-core/25 bg-background/60 px-3 py-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-mist">
                    {tier.halves === form.split_halves.halves_count ? t("sessions.create.pricing.fullMatch") : t(tier.halves === 1 ? "sessions.create.split.halvesCount.one" : "sessions.create.split.halvesCount.other", { count: tier.halves })}
                  </span>
                  <strong className="mt-1 block text-sm tabular-nums text-emerald-glow">
                    MYR {(tier.price_cents / 100).toFixed(2)}
                  </strong>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-mist">{t("sessions.create.pricing.editNote")}</p>
            <p className="text-[11px] leading-relaxed text-mist">
              Upload one reusable static DuitNow QR, with no fixed amount embedded.
              Every player sees the SAME QR, with their own selected package amount above it.
            </p>
            {wizardFeeCents(form, Number(form.capacity) || 1) > 0 ? (
              <PaymentQrUploader
                requireReusableStatic
                value={form.payment_qr_url}
                verified={form.payment_qr_verified}
                onChange={(url, verified) =>
                  update({ payment_qr_url: url, payment_qr_verified: verified })
                }
              />
            ) : (
              <p className="text-xs text-mist">{t("sessions.create.pricing.allFree")}</p>
            )}
          </div>
        ) : (
          <>
        <div className="grid grid-cols-3 gap-1.5">
          {FEE_MODES.map((m) => (
            <Pill
              key={m.v}
              active={form.fee_mode === m.v}
              onClick={() =>
                update({
                  fee_mode: m.v,
                  fee_cents: m.v === "free" ? 0 : form.fee_cents,
                  payment_qr_url: m.v === "free" ? null : form.payment_qr_url,
                })
              }
            >
              {t(`sessions.create.${m.l}`)}
            </Pill>
          ))}
        </div>
        {/* Approval/access logic lives in the Access field below — no duplication here. */}
        {form.fee_mode !== "free" && (
          <>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.22em] text-muted-foreground">
              {form.fee_mode === "split" ? "Total bill to split" : "Price per player"}
            </p>
            <div className="mt-1 grid grid-cols-[1fr_auto] gap-2">
              <input
                type="number"
                min={0}
                step="0.5"
                value={form.fee_cents / 100}
                onChange={(e) =>
                  update({ fee_cents: Math.round(parseFloat(e.target.value || "0") * 100) })
                }
                className="premium-input"
                placeholder="0.00"
                aria-label={
                  form.fee_mode === "split" ? t("sessions.create.pricing.totalBill") : t("sessions.create.pricing.perPlayer")
                }
              />
              <select
                value={form.currency}
                onChange={(e) => update({ currency: e.target.value })}
                className="premium-input min-w-[5rem]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            {form.fee_mode === "split" && <SplitPreview form={form} />}
            <PaymentQrUploader
              value={form.payment_qr_url}
              verified={form.payment_qr_verified}
              onChange={(url, verified) =>
                update({ payment_qr_url: url, payment_qr_verified: verified })
              }
            />
            {!form.payment_qr_url && (
              <p className="mt-2 flex items-start gap-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-[11px] leading-relaxed text-gold">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-bold">{t("sessions.create.qr.required.strong")}</strong>{" "}
                  {t("sessions.create.qr.required.body")}
                </span>
              </p>
            )}
          </>
        )}
          </>
        )}
      </Field>

      <Field label={t("sessions.create.section.visibility")} asGroup>
        <div className="grid grid-cols-2 gap-1.5">
          {VIS.map((opt) => {
            const Icon = opt.icon;
            return (
              <Pill
                key={opt.v}
                active={form.visibility === opt.v}
                onClick={() => update({ visibility: opt.v })}
                icon={<Icon className="h-3.5 w-3.5" />}
              >
                {t(`sessions.create.${opt.l}`)}
              </Pill>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-mist">{t("sessions.create.visibility.helper")}</p>
      </Field>

      <Field label={t("sessions.create.section.access")} asGroup>
        <div className="grid grid-cols-2 gap-1.5">
          <Pill
            active={form.access === "open"}
            onClick={() => update({ access: "open" })}
            icon={<Unlock className="h-3.5 w-3.5" />}
          >
            {t("sessions.create.access.open")}
          </Pill>
          <Pill
            active={form.access === "private"}
            onClick={() => update({ access: "private" })}
            icon={<Lock className="h-3.5 w-3.5" />}
          >
            {t("sessions.create.access.pillPrivate")}
          </Pill>
        </div>
        <p className="mt-1.5 text-[11px] text-mist">
          {(() => {
            const v = form.visibility;
            const a = form.access;
            const paid = wizardFeeCents(form, Number(form.capacity) || 1) > 0;
            const baseDiscover =
              v === "public"
                ? t("sessions.create.visibility.desc.anyone")
                : v === "club"
                  ? t("sessions.create.visibility.desc.club")
                  : v === "private"
                    ? t("sessions.create.visibility.desc.invite")
                    : t("sessions.create.visibility.desc.hidden");
            const baseJoin =
              a === "open"
                ? paid
                  ? t("sessions.create.join.autoPaid")
                  : t("sessions.create.join.instantFree")
                : paid
                  ? t("sessions.create.join.approvalPaid")
                  : t("sessions.create.join.approvalFree");
            return `${baseDiscover} ${baseJoin}`;
          })()}
        </p>
      </Field>

      <Field label={t("sessions.create.skill.label")} asGroup>
        <div className="flex flex-wrap gap-1.5">
          {SKILL.map((s) => (
            <Pill
              key={s}
              active={(form.min_skill ?? "any") === s}
              onClick={() => update({ min_skill: s === "any" ? null : s })}
            >
              {t(`sessions.create.skillPill.${s}`)}
            </Pill>
          ))}
        </div>
      </Field>

      <Field label={t("sessions.create.section.gender")} asGroup>
        <div className="grid grid-cols-3 gap-1.5">
          {GENDER.map((g) => (
            <Pill
              key={g.v}
              active={form.gender === g.v}
              onClick={() => update({ gender: g.v })}
              icon={<UsersRound className="h-3.5 w-3.5" />}
            >
              {t(`sessions.create.${g.l}`)}
            </Pill>
          ))}
        </div>
      </Field>

      <Field label={t("sessions.create.section.recurrence")} asGroup>
        <div className="flex flex-wrap gap-1.5">
          {RECURRENCE.map((r) => (
            <Pill
              key={r.l}
              active={form.recurrence_rule === r.v}
              onClick={() => update({ recurrence_rule: r.v })}
              icon={<Repeat className="h-3.5 w-3.5" />}
            >
              {t(`sessions.create.${r.l}`)}
            </Pill>
          ))}
        </div>
      </Field>
    </div>
  );
}

/* ───────────────────────── Step 4 — Review ───────────────────────── */
function ReviewStep({
  form,
  sportMeta,
  tagline,
  liveSessionId,
}: {
  form: any;
  sportMeta: ReturnType<typeof getSportMeta>;
  tagline: string;
  liveSessionId: string | null;
}) {
  const { t, locale } = useI18n();
  // Show what a PLAYER pays, which is the number that actually gets stored.
  // The old label read "MYR 120.00 · split" for a bill the host wanted divided
  // twelve ways — and then charged all twelve of them 120.
  const perHead = perHeadCents(form.fee_mode, Number(form.fee_cents) || 0, Number(form.capacity) || 1);
  const feeLabel =
    SPLIT_HALVES_RELEASE_ENABLED && form.split_halves
      ? `${t("sessions.create.slots.payg")} · ${splitHalvesPriceSummary(form.split_halves)}`
      : form.fee_mode === "free"
      ? t("sessions.create.fee.free")
      : `${t("sessions.create.review.feePerPlayer", { currency: form.currency, amount: (perHead / 100).toFixed(2) })}${
          form.fee_mode === "split"
            ? ` · ${t("sessions.create.split.preview", { currency: form.currency, amount: ((Number(form.fee_cents) || 0) / 100).toFixed(2), count: Math.max(1, Number(form.capacity) || 1) })}`
            : ""
        }`;
  const start = form.start_at ? new Date(form.start_at) : null;
  const end = form.end_at ? new Date(form.end_at) : null;

  // Live joined count — counts actual joined rows only. Attended is not part
  // of the creation-time slots indicator because a newly-created session has
  // no attendance state yet. Host inclusion follows the durable host row that
  // createSession now creates before returning success.
  const [joinedCount, setJoinedCount] = useState(form.include_host ? 1 : 0);
  const [countUnavailable, setCountUnavailable] = useState(false);
  const fetchJoinedCount = useServerFn(getSessionJoinedCount);
  useEffect(() => {
    if (!liveSessionId || !SESSION_ID_RE.test(liveSessionId)) {
      setJoinedCount(form.include_host ? 1 : 0);
      setCountUnavailable(false);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      let request = wizardSlotsCountRequests.get(liveSessionId);
      if (!request) {
        request = fetchJoinedCount({ data: { sessionId: liveSessionId } });
        wizardSlotsCountRequests.set(liveSessionId, request);
      }
      try {
        const res = await request;
        if (!cancelled && typeof res?.count === "number") {
          setJoinedCount(res.count);
          setCountUnavailable(false);
        }
      } catch (error) {
        if (!cancelled) {
          setCountUnavailable(true);
          console.warn("[sessions.new] live slots count failed", {
            sessionId: liveSessionId,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        if (wizardSlotsCountRequests.get(liveSessionId) === request) {
          wizardSlotsCountRequests.delete(liveSessionId);
        }
      }
    };
    refresh();
    const cleanup = createSafeChannel(`wizard-slots:${liveSessionId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${liveSessionId}`,
        },
        () => {
          refresh();
        },
      ),
    );
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [liveSessionId, fetchJoinedCount, form.include_host]);

  const remaining = Math.max(0, Number(form.capacity) - joinedCount);
  const pct = Math.min(1, joinedCount / Math.max(1, Number(form.capacity)));

  return (
    <div className="space-y-4">
      <PremiumCard tone="emerald" pad="lg" className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-emerald-glow/55 to-transparent" />
        <div className="relative flex items-start gap-3 sm:gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-emerald-core/30 bg-emerald-core/10 text-2xl">
            {sportMeta?.emoji ?? "🏆"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {sportMeta?.name ?? t("sessions.create.review.sessionFallback")}
            </p>
            <h2 className="mt-1 break-words font-display text-[21px] font-semibold leading-tight tracking-tight text-pearl">
              {form.title || t("sessions.create.untitled")}
            </h2>
            {tagline && (
              <p className="mt-1.5 flex items-start gap-1 text-[12px] italic text-mist">
                <DiamondIcon className="mt-0.5 h-3 w-3 shrink-0" still />
                {tagline}
              </p>
            )}
          </div>
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2.5 text-[12px]">
          <Stat k={t("sessions.create.review.when")} v={start ? `${start.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}${end && !isNaN(end.getTime()) ? ` – ${end.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}` : ""}` : "—"} />
          <Stat k={t("sessions.create.venue.label")} v={form.venue_name || form.venue_address || "—"} />
          <Stat k={t("sessions.create.capacity.label")} v={t("sessions.create.review.capacityPlayers", { count: form.capacity })} />
          <Stat k={t("sessions.create.section.visibility")} v={t(`sessions.create.vis.${form.visibility}`)} />
          <div className="col-span-2 rounded-xl border border-emerald-core/25 bg-emerald-core/5 px-3 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-emerald-glow">
              {SPLIT_HALVES_RELEASE_ENABLED && form.split_halves ? t("sessions.create.slots.payg") : t("sessions.create.slots.playerFee")}
            </p>
            {SPLIT_HALVES_RELEASE_ENABLED && form.split_halves ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {form.split_halves.tiers.map((tier: SplitHalvesConfig["tiers"][number]) => (
                  <span key={tier.halves} className="rounded-lg border border-white/10 bg-background/55 px-3 py-2 text-xs font-semibold text-pearl">
                    {splitHalvesTierLabel(tier.halves, form.split_halves.halves_count)}
                    <span className="ml-2 text-emerald-glow">RM{(tier.price_cents / 100).toFixed(2)}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 break-words text-sm font-semibold text-pearl">{feeLabel}</p>
            )}
          </div>
          <Stat k={t("sessions.create.section.gender")} v={t(`sessions.create.gender.${form.gender}`)} />
          <Stat k={t("sessions.create.review.skill")} v={form.min_skill ? t(`sessions.create.skillPill.${form.min_skill}`) : t("sessions.create.review.skillAny")} />
          <div className="col-span-2">
            <Stat k={t("sessions.create.section.recurrence")} v={(() => { const r = RECURRENCE.find((x) => x.v === form.recurrence_rule); return r ? t(`sessions.create.${r.l}`) : t("sessions.create.recurrence.oneoff"); })()} />
          </div>
        </div>
      </PremiumCard>

      {/* Live remaining slots */}
      <PremiumCard tone="emerald" pad="md" className="relative overflow-hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="relative grid h-2 w-2 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-glow/60" />
              <span className="relative h-2 w-2 rounded-full bg-emerald-glow" />
            </span>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              {liveSessionId ? t("sessions.create.slots.confirmed") : t("sessions.create.slots.afterPublish")}
            </p>
          </div>
          <motion.span
            key={remaining}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 360, damping: 24 }}
            className="font-display text-2xl font-bold text-pearl"
          >
            {remaining}
            <span className="ml-1 text-[11px] font-semibold text-mist">/ {form.capacity}</span>
          </motion.span>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-background/60">
          <motion.div
            className="h-full bg-gradient-emerald shadow-emerald-soft"
            initial={false}
            animate={{ width: `${pct * 100}%` }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
        <p className="mt-2 text-[11px] text-mist">
          {countUnavailable
            ? t("sessions.create.slots.unavailable")
            : liveSessionId
              ? t(joinedCount === 1 ? "sessions.create.review.playersIn.one" : "sessions.create.review.playersIn.other", { count: joinedCount })
              : form.include_host
                ? t("sessions.create.review.hostSeat", { remaining })
                : t("sessions.create.review.spotsAvailable", { remaining })}
        </p>
      </PremiumCard>

      <PremiumCard tone="gold" pad="md" className="flex items-center gap-3">
        <Eye className="h-4 w-4 text-gold" />
        <p className="text-[12px] text-mist">
          <span className="font-semibold text-pearl">{t("sessions.create.review.totalSpots", { count: form.capacity })}</span>{" "}
          {form.visibility === "public"
            ? t("sessions.create.next.discover")
            : t("sessions.create.next.share")}
        </p>
      </PremiumCard>
    </div>
  );
}

/* ───────────────────────── Primitives ───────────────────────── */
function Field({
  label,
  hint,
  error,
  children,
  asGroup = false,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
  /** Use a group for a field with multiple controls. A wrapping HTML label
   * delegates clicks on read-only tier cards to the hidden QR upload input. */
  asGroup?: boolean;
}) {
  const Wrapper: "div" | "label" = asGroup ? "div" : "label";
  const errorId = useId();
  // Wire the error to the control: aria-invalid marks it, aria-describedby
  // makes screen readers announce the message with the field (WCAG 3.3.1 /
  // 4.1.3). Only a single element child can take the props; composite
  // children keep the role="alert" announcement below.
  const wiredChildren =
    error && isValidElement(children)
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
          "aria-invalid": true,
          "aria-describedby": errorId,
        })
      : children;
  return (
    <Wrapper className="block" role={asGroup ? "group" : undefined} aria-label={asGroup ? label : undefined}>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">{label}</span>
        {hint && !error && <span className="text-[10px] text-mist">{hint}</span>}
      </div>
      {wiredChildren}
      {error && (
        <p id={errorId} className="mt-1.5 text-[11px] font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </Wrapper>
  );
}

function Pill({
  active,
  onClick,
  children,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] transition",
        active
          ? "border-emerald-core bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
          : "border-border bg-card text-mist hover:border-emerald-core/30 hover:text-pearl",
      )}
    >
      {icon}
      {children}
    </motion.button>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 p-2.5">
      <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-mist">{k}</p>
      <p className="mt-1 break-words text-[13px] font-semibold leading-snug text-pearl">{v}</p>
    </div>
  );
}

function FloatingParticles({ tone }: { tone: string }) {
  const items = useMemo(
    () =>
      Array.from({ length: 14 }).map((_, i) => ({
        id: i,
        x: Math.random() * 100,
        delay: Math.random() * 6,
        duration: 8 + Math.random() * 6,
        size: 2 + Math.random() * 3,
      })),
    [],
  );
  const color =
    tone === "gold"
      ? "bg-gold/40"
      : tone === "rose"
        ? "bg-rose-300/40"
        : tone === "violet"
          ? "bg-violet-300/40"
          : tone === "amber"
            ? "bg-amber-300/40"
            : tone === "cyan"
              ? "bg-cyan-300/40"
              : tone === "sky"
                ? "bg-sky-300/40"
                : tone === "lime"
                  ? "bg-lime-300/40"
                  : "bg-emerald-glow/40";
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((p) => (
        <motion.span
          key={p.id}
          initial={{ y: "110%", opacity: 0 }}
          animate={{ y: "-10%", opacity: [0, 0.8, 0] }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: "linear",
          }}
          style={{ left: `${p.x}%`, width: p.size, height: p.size }}
          className={cn("absolute rounded-full blur-[1px]", color)}
        />
      ))}
    </div>
  );
}

/**
 * Server attestation decodes stored PNG/JPEG/WebP with a bounded 4 MP WASM
 * pipeline; a browser can decode a >4 MP original because it scans a scaled
 * canvas. Save a bounded PNG *and independently decode it again* so "Verified"
 * describes the exact bytes the server receives, not only the original photo.
 * This is an image conversion, not a QR payload transformation.
 */
async function prepareServerReadableQr(file: File, expectedPayload: string): Promise<File> {
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not open QR image — use a PNG or JPEG screenshot."));
      image.src = blobUrl;
    });
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This device cannot prepare the QR image. Try a PNG screenshot.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob || blob.size > 5 * 1024 * 1024) {
      throw new Error("The verified QR is too large to upload. Crop to the QR and try again.");
    }
    const prepared = new File([blob], "verified-qr.png", { type: "image/png" });
    const rescanned = await validatePaymentQr(prepared);
    if (!rescanned.ok || rescanned.payload !== expectedPayload) {
      throw new Error("The saved image could not reproduce your QR. Use a clear PNG screenshot.");
    }
    return prepared;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function PaymentQrUploader({
  value,
  verified,
  onChange,
  requireReusableStatic = false,
}: {
  value: string | null;
  verified: boolean;
  onChange: (url: string | null, verified: boolean) => void;
  requireReusableStatic?: boolean;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const checkUploadedQr = useServerFn(preflightSplitCreateQr);
  const [busy, setBusy] = useState(false);
  const [checkingStored, setCheckingStored] = useState(false);
  const [retryServerCheck, setRetryServerCheck] = useState(0);
  const [serverValidatedUrl, setServerValidatedUrl] = useState<string | null>(null);
  const lastCheckedUrlRef = useRef<string | null>(null);
  const [scanError, setScanError] = useState<{ message: string; code: QrErrorCode } | null>(null);

  // A draft-restored "verified" bit is not proof of server verification.
  // Recheck one existing private QR read-only before showing a green badge.
  // The object and URL remain unchanged when the verification passes.
  useEffect(() => {
    if (!requireReusableStatic || !value) {
      setServerValidatedUrl(null);
      return;
    }
    if (lastCheckedUrlRef.current === value) return;
    lastCheckedUrlRef.current = value;
    let cancelled = false;
    setCheckingStored(true);
    void checkUploadedQr({ data: { payment_qr_url: value } })
      .then((result) => {
        if (cancelled) return;
        if (result?.ok) {
          setServerValidatedUrl(value);
          setScanError(null);
          if (!verified) onChange(value, true);
        } else {
          setServerValidatedUrl(null);
          const failure = splitQrPreflightFeedback(result?.code);
          setScanError({
            message: failure.message,
            code: failure.category === "service" ? "server_unavailable" : failure.category === "image" ? "decode_failed" : "non_payment_payload",
          });
          if (verified) onChange(value, false);
        }
      }).catch(() => {
        if (cancelled) return;
        setServerValidatedUrl(null);
        setScanError({
          message: t("sessions.create.qr.err.verifyDown"),
          code: "server_unavailable",
        });
        if (verified) onChange(value, false);
      }).finally(() => {
        if (!cancelled) setCheckingStored(false);
      });
    return () => { cancelled = true; };
    // Last-checked URL dedupes rerenders caused by onChange and server-fn identity.
  }, [value, requireReusableStatic, verified, onChange, checkUploadedQr, retryServerCheck]);

  async function pick(f: File | null) {
    if (!f) return;
    setScanError(null);
    if (!isAllowedImage(f) || /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)) {
      toast.error(t("sessions.create.qr.err.format"));
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast.error(t("sessions.create.qr.err.under5mb"));
      return;
    }
    setBusy(true);
    try {
      const result = await validatePaymentQr(f);
      if (!result.ok) {
        setScanError({ message: result.reason, code: result.code });
        toast.error(t("sessions.create.qr.err.rejected"), { description: result.reason });
        void reportScanAnalytics({
          scan_kind: "host_qr",
          outcome: "rejected",
          error_code: result.code ?? "qr_rejected",
          image_source: inferImageSource({ file: f }),
        });
        return;
      }
      if (requireReusableStatic) {
        const reusable = verifyReusableSplitHalvesQr(result.payload);
        if (!reusable.ok) {
          setScanError({ message: reusable.reason, code: "non_payment_payload" });
          toast.error(t("sessions.create.qr.err.staticOnly"), { description: reusable.reason });
          return;
        }
      }
      const prepared = await prepareServerReadableQr(f, result.payload);
      // Never upload into a guessed/anonymous or stale account folder. The
      // server attestation requires ownership of this exact private key.
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (authError || !uid) throw new Error(t("sessions.create.qr.err.sessionExpired"));
      const path = `${uid}/qr-${Date.now()}.png`;
      const up = await supabase.storage
        .from("manual-payments")
        .upload(path, prepared, { contentType: "image/png", upsert: false });
      if (up.error) throw up.error;
      const { data: signed } = await supabase.storage
        .from("manual-payments")
        .createSignedUrl(path, 60 * 60 * 24 * 90);
      if (!signed?.signedUrl) throw new Error(t("sessions.create.qr.err.signUpload"));
      // The screenshot may decode in a browser but not on the server. Verify
      // the *stored bytes* before presenting a green "Verified" badge. Submit
      // still repeats attestation immediately before the canonical create.
      if (requireReusableStatic) {
        try {
          const serverCheck = await checkUploadedQr({
            data: { payment_qr_url: signed.signedUrl },
          });
          if (!serverCheck?.ok) {
            const failure = splitQrPreflightFeedback(serverCheck?.code);
            const preserveApproved = !!value && verified && serverValidatedUrl === value;
            if (failure.shouldKeepUpload && !preserveApproved) {
              // First upload: keep the unverified URL in the saved draft for
              // Retry check. Do not make the host re-upload on provider outage.
              lastCheckedUrlRef.current = signed.signedUrl;
              onChange(signed.signedUrl, false);
            } else {
              // Replacement failed; an existing server-attested QR always wins.
              void supabase.storage.from("manual-payments").remove([path]).catch(() => {});
            }
            if (!preserveApproved) {
              setScanError({
                message: failure.message,
                code: failure.category === "service" ? "server_unavailable" : failure.category === "image" ? "decode_failed" : "non_payment_payload",
              });
            }
            toast.error(t("sessions.create.qr.err.incompleteTitle"), {
              description: preserveApproved ? t("sessions.create.qr.err.replaceNotApplied") : failure.message,
            });
            return;
          }
        } catch {
          const preserveApproved = !!value && verified && serverValidatedUrl === value;
          const message = preserveApproved
            ? t("sessions.create.qr.err.replaceDown")
            : t("sessions.create.qr.err.serviceDown");
          if (preserveApproved) {
            void supabase.storage.from("manual-payments").remove([path]).catch(() => {});
          } else {
            setScanError({ message, code: "server_unavailable" });
            lastCheckedUrlRef.current = signed.signedUrl;
            onChange(signed.signedUrl, false);
          }
          toast.error(t("sessions.create.qr.err.unavailableTitle"), { description: message });
          return;
        }
      }
      if (requireReusableStatic) {
        lastCheckedUrlRef.current = signed.signedUrl;
        setServerValidatedUrl(signed.signedUrl);
      }
      onChange(signed.signedUrl, true);
      toast.success(t("sessions.create.qr.verifiedTitle"), { description: requireReusableStatic ? t("sessions.create.qr.verifiedBody") : result.previewLabel });
      void reportScanAnalytics({
        scan_kind: "host_qr",
        outcome: "success",
        image_source: inferImageSource({ file: f }),
      });
    } catch (e: any) {
      toast.error(e.message ?? t("sessions.create.qr.err.uploadFailed"));
      void reportScanAnalytics({
        scan_kind: "host_qr",
        outcome: "failed",
        error_code: "upload_failed",
        image_source: inferImageSource({ file: f }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.24em] text-gold">
        {t("sessions.create.qr.sectionLabel")}
      </p>
      {!value && <UploadGuidanceCard variant="qr" />}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg"
        className="hidden"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0] ?? null;
          e.currentTarget.value = "";
          void pick(file);
        }}
      />
      {value ? (
        <div className="flex items-stretch gap-2 rounded-2xl border border-border bg-card p-2">
          <img src={value} alt={t("sessions.create.qr.duitnow")} className="h-24 w-24 rounded-xl object-cover" />
          <div className="flex flex-1 flex-col justify-between py-1">
            {verified && (!requireReusableStatic || serverValidatedUrl === value) ? (
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-glow">
                <ShieldCheck className="h-3.5 w-3.5" />
                {requireReusableStatic ? t("sessions.create.qr.serverVerified") : t("sessions.create.qr.verifiedTitle")}
              </p>
            ) : (
              <p className="text-[11px] text-mist" role="status">
                {checkingStored ? t("sessions.create.qr.checkingSaved") : t("sessions.create.qr.needsServer")}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {requireReusableStatic && value !== serverValidatedUrl && !checkingStored && (
                <button
                  type="button"
                  onClick={() => {
                    lastCheckedUrlRef.current = null;
                    setRetryServerCheck((n) => n + 1);
                  }}
                  className="rounded-full border border-emerald-core/40 px-3 py-1.5 text-[10px] font-bold text-emerald-glow"
                >
                  {t("sessions.create.qr.retryCheck")}
                </button>
              )}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="flex-1 rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-pearl disabled:opacity-50"
              >
                {busy ? t("sessions.create.qr.verifyingShort") : t("sessions.create.qr.replace")}
              </button>
              <button
                type="button"
                onClick={() => onChange(null, false)}
                className="rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist"
              >
                {t("sessions.create.qr.remove")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-black/20 px-4 py-5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist transition hover:border-gold/50 hover:text-gold disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {busy ? t("sessions.create.qr.verifying") : t("sessions.create.qr.upload")}
        </button>
      )}
      {scanError && <QrRejectionCard error={scanError} onRetry={() => inputRef.current?.click()} />}
    </div>
  );
}

/* ─── Rich QR rejection explainer ─── */
const ERROR_META: Record<QrErrorCode, { icon: React.ElementType; title: string; tips: string[] }> =
  {
    image_too_small: {
      icon: ImageOff,
      title: "qr.tooSmall.title",
      tips: [
        "qr.tooSmall.1",
        "qr.tooSmall.2",
      ],
    },
    image_flat: {
      icon: ImageOff,
      title: "qr.blank.title",
      tips: [
        "qr.blank.1",
        "qr.blank.2",
      ],
    },
    no_qr_detected: {
      icon: ScanLine,
      title: "qr.none.title",
      tips: [
        "qr.none.1",
        "qr.none.2",
        "qr.none.3",
      ],
    },
    unstable_decode: {
      icon: AlertTriangle,
      title: "qr.unstable.title",
      tips: [
        "qr.unstable.1",
        "qr.unstable.2",
        "qr.unstable.3",
      ],
    },
    payload_too_short: {
      icon: Type,
      title: "qr.short.title",
      tips: [
        "qr.short.1",
        "qr.short.2",
        "qr.short.3",
      ],
    },
    payload_suspicious: {
      icon: AlertTriangle,
      title: "qr.suspicious.title",
      tips: [
        "qr.suspicious.1",
        "qr.suspicious.2",
        "qr.suspicious.3",
      ],
    },
    non_payment_payload: {
      icon: AlertTriangle,
      title: "qr.notPayment.title",
      tips: [
        "qr.notPayment.1",
        "qr.notPayment.2",
        "qr.notPayment.3",
      ],
    },
    decode_failed: {
      icon: ImageOff,
      title: "qr.unreadable.title",
      tips: [
        "qr.unreadable.1",
        "qr.unreadable.2",
        "qr.unreadable.3",
      ],
    },
    server_unavailable: {
      icon: AlertTriangle,
      title: "qr.serverDown.title",
      tips: [
        "qr.serverDown.1",
        "qr.serverDown.2",
        "qr.serverDown.3",
      ],
    },
  };

function QrRejectionCard({
  error,
  onRetry,
}: {
  error: { message: string; code: QrErrorCode };
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const meta = ERROR_META[error.code] ?? {
    icon: AlertTriangle,
    title: "qr.uploadFailedTitle",
    tips: [error.message],
  };
  const Icon = meta.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-3 space-y-2 rounded-2xl border border-red-500/20 bg-red-500/8 p-4"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-500/15">
          <Icon className="h-3.5 w-3.5 text-red-400" />
        </div>
        <div className="flex-1">
          <p className="text-[12px] font-semibold text-red-300">{meta.title.startsWith("qr.") ? t(`sessions.create.${meta.title}`) : meta.title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-red-200/80">{error.message}</p>
        </div>
      </div>
      <ul className="space-y-1.5 pl-10">
        {meta.tips.map((tip, i) => (
          <li key={i} className="flex items-start gap-2 text-[11px] text-mist">
            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-red-400/60" />
            {tip.startsWith("qr.") ? t(`sessions.create.${tip}`) : tip}
          </li>
        ))}
      </ul>
      {error.code !== "server_unavailable" && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-10 mt-1 inline-flex items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-red-300 transition hover:bg-red-500/15"
        >
          <RefreshCw className="h-3 w-3" />
          {t("sessions.create.qr.tryAnother")}
        </button>
      )}
    </motion.div>
  );
}

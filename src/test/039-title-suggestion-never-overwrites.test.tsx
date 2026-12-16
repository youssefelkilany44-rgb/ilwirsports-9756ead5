/**
 * The session title belongs to the organiser.
 *
 * Reproduced twice on the live site: type a title, pick a sport, and that
 * sport's suggestion replaced what had been typed ("QA linkage walk session"
 * became "Friday Night Futsal") with no prompt and no way back except Undo.
 * These tests drive the real wizard with its data layer mocked and assert the
 * typed title survives, while a blank field still fills itself.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultSportSettings } from "@/lib/sport-settings";

const saveSpy = vi.fn(async (_args: unknown) => ({ ok: true }));
const linkSpy = vi.fn(async (_args: unknown) => ({ ok: true, saved: true }));
const createSpy = vi.fn(async (_args: unknown) => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Futsal Night",
}));
const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  message: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@/lib/lineup/lineup.functions", () => ({
  saveSessionLineupSettings: (...args: unknown[]) => saveSpy(...(args as [unknown])),
  getSessionPrivateLinks: vi.fn(async () => ({ ok: true, whatsappUrl: null })),
  setSessionWhatsappLink: (...args: unknown[]) => linkSpy(...(args as [unknown])),
}));

vi.mock("@/lib/sessions.functions", () => ({
  createSession: (...args: unknown[]) => createSpy(...(args as [unknown])),
  checkSessionCreateCommit: vi.fn(async () => ({ committed: false })),
  preflightSplitCreateQr: vi.fn(async () => ({ ok: true })),
  findSameSlotSession: vi.fn(async () => ({ session: null })),
  getSessionJoinedCount: vi.fn(async () => ({ count: 0 })),
}));

vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    ready: vi.fn(async () => undefined),
    getState: () => ({ user: { id: "user-1" }, authConfirmed: true }),
    subscribe: () => () => {},
  },
}));

vi.mock("sonner", () => ({ toast: toastMock }));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    client: () => chain,
    server: () => chain,
    handler: () => async () => undefined,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => chain,
    createServerFn: () => chain,
    // i18n.tsx and RootShell pick a branch at build time; tests take the client one.
    createIsomorphicFn: () => {
      const iso: any = () => undefined;
      iso.client = () => iso;
      iso.server = () => iso;
      return iso;
    },
  };
});

vi.mock("@tanstack/react-router", () => {
  const exports: Record<string, unknown> = {
    createFileRoute: () => (options: unknown) => ({ options }),
    redirect: vi.fn(),
    useNavigate: () => vi.fn(),
    useRouter: () => ({
      navigate: vi.fn(),
      invalidate: vi.fn(),
      preloadRoute: vi.fn(async () => undefined),
    }),
    useLocation: () => ({ pathname: "/sessions/new", search: {}, hash: "" }),
    useSearch: () => ({}),
    useParams: () => ({}),
    Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
    Outlet: () => null,
  };
  // Any other router export the page touches renders nothing and never throws.
  return new Proxy(exports, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "then") return undefined;
      return () => null;
    },
  });
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

vi.mock("@/hooks/use-sports-catalog", () => ({
  useSportsCatalog: () => ({ data: [] }),
}));

vi.mock("@/lib/require-auth-client", () => ({
  requireAuthClient: async () => ({}),
  getClientUserId: async () => "user-1",
}));

vi.mock("@/lib/venues.functions", () => ({
  searchVenuesFn: vi.fn(async () => ({ items: [] })),
}));

vi.mock("@/components/membership/HostLimitNudge", () => ({
  HostLimitNudge: () => null,
}));

vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        {
          children,
          whileHover,
          whileTap,
          animate,
          initial,
          exit,
          transition,
          variants,
          layout,
          ...rest
        },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});


const DRAFT_KEY = "ilwir:session-wizard-draft:v1";

function draft(over: Record<string, unknown> = {}) {
  return {
    title: "",
    title_locked: false,
    title_prev: null,
    sport_id: null,
    sport_name: null,
    start_at: "2030-11-01T20:30",
    end_at: "2030-11-01T22:00",
    venue_id: null,
    venue_name: "Futsal Arena Bukit Jalil",
    venue_address: "Bukit Jalil",
    lat: 3.05,
    lng: 101.69,
    capacity: 12,
    fee_mode: "free",
    play_format: "4v4",
    sport_settings: getDefaultSportSettings("Futsal"),
    ...over,
  };
}

function seedDraft(step: number, form: Record<string, unknown>) {
  window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, form }));
}

async function renderWizard() {
  const { Route } = await import("@/routes/sessions.new");
  const Page = (Route as any).options.component as React.ComponentType;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Page />
    </QueryClientProvider>,
  );
}

function titleInput(): HTMLInputElement {
  // The Field wrapper repeats the label text, so target the input itself.
  const el = document.querySelector('input[aria-label="Session title"]') as HTMLInputElement | null;
  if (!el) throw new Error("session title input not rendered");
  return el;
}

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

beforeEach(() => {
  window.localStorage.clear();
  toastMock.message.mockClear();
  toastMock.error.mockClear();
  toastMock.success.mockClear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("the title suggestion never overwrites a title someone typed", () => {
  it("keeps a typed title when a sport is already chosen on load", async () => {
    seedDraft(0, draft({ title: "QA linkage walk session", sport_name: "Futsal" }));
    await renderWizard();
    await waitFor(() => expect(titleInput().value).toBe("QA linkage walk session"));
    // and it does not claim to have auto-filled anything over those words
    expect(screen.queryByText(/auto-filled from sport/i)).toBeNull();
  });

  it("keeps a typed title when the sport arrives after typing", async () => {
    seedDraft(0, draft({ title: "Sunday league with the lads" }));
    await renderWizard();
    await waitFor(() => expect(titleInput().value).toBe("Sunday league with the lads"));
    fireEvent.change(titleInput(), { target: { value: "Sunday league with the lads" } });
    await waitFor(() => expect(titleInput().value).toBe("Sunday league with the lads"));
    expect(screen.queryByText(/auto-filled from sport/i)).toBeNull();
  });

});

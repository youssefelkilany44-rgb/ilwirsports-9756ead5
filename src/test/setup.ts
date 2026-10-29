// Vitest global setup: reset cross-test mutable state.
// Pin TZ so date-sensitive logic (discovery rails: "tonight"/"evening"/
// "after_work") behaves the same in CI (UTC default) as in production
// (browser using user-local tz). Kuala Lumpur is the canonical ILWIR tz.
process.env.TZ = "Asia/Kuala_Lumpur";

import "@testing-library/jest-dom/vitest";
import { beforeEach, vi } from "vitest";
import { __resetAuthLapseForTests } from "@/lib/auth-lapse";

// Global Supabase client mock.
//
// Why: `src/lib/auth-boot.ts` runs at module-import time in the browser env
// (happy-dom). Nearly every component/hook indirectly imports auth-boot via
// `useAuth`, `current-user`, or `use-user-id`. Without a mock, every such
// test crashes with `supabase.auth.getSession is not a function` (the real
// client also tries to construct a Realtime WebSocket which Node 22 cannot
// satisfy under happy-dom).
//
// Tests that need a richer Supabase surface can still `vi.mock(
// "@/integrations/supabase/client", ...)` inside the test file — vitest
// gives the per-file mock precedence over this setup-level default.
vi.mock("@/integrations/supabase/client", () => {
  const subscription = { unsubscribe: () => {} };
  const queryBuilder: any = {
    select: () => queryBuilder,
    insert: () => queryBuilder,
    update: () => queryBuilder,
    delete: () => queryBuilder,
    upsert: () => queryBuilder,
    eq: () => queryBuilder,
    neq: () => queryBuilder,
    gt: () => queryBuilder,
    gte: () => queryBuilder,
    lt: () => queryBuilder,
    lte: () => queryBuilder,
    like: () => queryBuilder,
    ilike: () => queryBuilder,
    in: () => queryBuilder,
    is: () => queryBuilder,
    or: () => queryBuilder,
    order: () => queryBuilder,
    limit: () => queryBuilder,
    range: () => queryBuilder,
    single: () => Promise.resolve({ data: null, error: null }),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (resolve: (v: any) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve),
  };
  const channel: any = {
    on: () => channel,
    subscribe: () => channel,
    unsubscribe: () => Promise.resolve("ok"),
    send: () => Promise.resolve("ok"),
    track: () => Promise.resolve("ok"),
    untrack: () => Promise.resolve("ok"),
  };
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription } }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
        signInWithPassword: vi
          .fn()
          .mockResolvedValue({ data: { session: null, user: null }, error: null }),
        signInWithOAuth: vi
          .fn()
          .mockResolvedValue({ data: { url: null, provider: "google" }, error: null }),
        signUp: vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: null }),
        refreshSession: vi
          .fn()
          .mockResolvedValue({ data: { session: null, user: null }, error: null }),
        setSession: vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: null }),
        updateUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        resetPasswordForEmail: vi.fn().mockResolvedValue({ data: {}, error: null }),
        exchangeCodeForSession: vi
          .fn()
          .mockResolvedValue({ data: { session: null, user: null }, error: null }),
        verifyOtp: vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: null }),
        resend: vi.fn().mockResolvedValue({ data: {}, error: null }),
      },
      from: vi.fn(() => queryBuilder),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      channel: vi.fn(() => channel),
      removeChannel: vi.fn().mockResolvedValue("ok"),
      removeAllChannels: vi.fn().mockResolvedValue([]),
      getChannels: vi.fn().mockReturnValue([]),
      functions: {
        invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
      },
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn().mockResolvedValue({ data: { path: "" }, error: null }),
          download: vi.fn().mockResolvedValue({ data: null, error: null }),
          remove: vi.fn().mockResolvedValue({ data: [], error: null }),
          list: vi.fn().mockResolvedValue({ data: [], error: null }),
          createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: "" }, error: null }),
          getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: "" } }),
        })),
      },
    },
  };
});

beforeEach(() => {
  __resetAuthLapseForTests();
});

/**
 * Locale provider for component tests.
 *
 * 021 FR-001 moved the locale store from a module singleton to a per-request
 * `LocaleStoreProvider`, and `useLocaleStore` now throws when the provider is
 * missing — correct for SSR (no request may read another request's locale),
 * but it means every component test that touches `useI18n` has to mount the
 * provider that the real tree always supplies.
 *
 * Rather than edit ~40 test files (and re-break them the next time a component
 * starts using `useI18n`), this setup wraps `render` / `rerender` in the same
 * provider the app mounts, seeded to `"en"` so English assertions stay
 * deterministic. Tests that need another locale still wrap explicitly with
 * their own `<LocaleStoreProvider initial="…">` — the inner provider wins.
 *
 * The production guard is untouched: outside the test runner a missing
 * provider still throws.
 */
vi.mock("@testing-library/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@testing-library/react")>();
  const React = await import("react");
  // `importActual`, not a plain import: a test file may `vi.mock("@/lib/i18n")`
  // to pin translations, and that factory need not re-export the provider. The
  // provider is only a context — the real one composes with a mocked `t()`.
  const { LocaleStoreProvider } = await vi.importActual<typeof import("@/lib/i18n")>(
    "@/lib/i18n",
  );

  const wrap = (ui: React.ReactNode) =>
    React.createElement(LocaleStoreProvider, { initial: "en", children: ui } as never);

  return {
    ...actual,
    render: (ui: React.ReactElement, options?: Parameters<typeof actual.render>[1]) => {
      const result = actual.render(wrap(ui), options);
      const rerender = result.rerender;
      // `rerender` replaces the tree wholesale, so it has to re-apply the wrapper.
      result.rerender = (next: React.ReactNode) => rerender(wrap(next));
      return result;
    },
  };
});

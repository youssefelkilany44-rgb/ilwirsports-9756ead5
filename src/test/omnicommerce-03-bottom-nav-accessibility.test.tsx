import type { AnchorHTMLAttributes } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BottomNav } from "@/components/layout/BottomNav";
import type { FeatureFlag, FeatureKey } from "@/lib/feature-flags";
import {
  clearLocaleCookie,
  LOCALES,
  LOCALE_STORAGE_KEY,
  LocaleStoreProvider,
  translate,
  useI18n,
  type Locale,
} from "@/lib/i18n";
import { PRIMARY_NAV_ITEMS } from "@/lib/main-nav";

const fixture = vi.hoisted(() => ({
  path: "/",
  cart: 0,
  unread: 0,
  flags: {} as Partial<Record<FeatureKey, FeatureFlag>>,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname: fixture.path } }),
}));
vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlags: () => fixture.flags,
}));
vi.mock("@/hooks/use-cart-count", () => ({ useCartCount: () => fixture.cart }));
vi.mock("@/hooks/use-chats-unread-total", () => ({
  useChatsUnreadTotal: () => fixture.unread,
}));
vi.mock("@/lib/perf", () => ({ markTabSwitchStart: vi.fn() }));
vi.mock("@/lib/nav-log", () => ({ navLog: vi.fn() }));

function nav(locale: Locale) {
  return (
    <LocaleStoreProvider initial={locale}>
      <BottomNav />
    </LocaleStoreProvider>
  );
}

function unavailable(key: FeatureKey, status: FeatureFlag["status"]): FeatureFlag {
  return { key, status, enabled: false, title: null, message: null };
}

let previousLang: string | null;
let previousDir: string | null;

beforeEach(() => {
  fixture.path = "/";
  fixture.cart = 0;
  fixture.unread = 0;
  fixture.flags = {};
  previousLang = document.documentElement.getAttribute("lang");
  previousDir = document.documentElement.getAttribute("dir");
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  clearLocaleCookie();
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  clearLocaleCookie();
  for (const [name, value] of [
    ["lang", previousLang],
    ["dir", previousDir],
  ] as const) {
    if (value === null) document.documentElement.removeAttribute(name);
    else document.documentElement.setAttribute(name, value);
  }
});

describe("primary navigation accessible names", () => {
  it.each(LOCALES)("matches all seven visible labels in %s", (locale) => {
    render(nav(locale));
    const region = screen.getByRole("navigation", { name: translate(locale, "nav.primary") });
    const links = within(region).getAllByRole("link");
    expect(links).toHaveLength(7);
    PRIMARY_NAV_ITEMS.forEach((item, index) => {
      const label = translate(locale, `nav.${item.accent}`);
      expect(links[index]).toHaveAccessibleName(label);
      expect(within(links[index]).getByText(label, { exact: true })).toBeVisible();
      expect(links[index]).toHaveAttribute("href", item.to);
    });
  });

  it("updates names after a real locale change without remounting the navigation", () => {
    function SwitchLocale() {
      const { setLocale } = useI18n();
      return <button onClick={() => setLocale("ar")}>Choose Arabic</button>;
    }
    render(
      <LocaleStoreProvider initial="en">
        <SwitchLocale />
        <BottomNav />
      </LocaleStoreProvider>,
    );
    const home = screen.getByRole("link", { name: translate("en", "nav.home") });
    fireEvent.click(screen.getByRole("button", { name: "Choose Arabic" }));
    expect(screen.getByRole("link", { name: translate("ar", "nav.home") })).toBe(home);
    expect(home).toHaveAttribute("aria-current", "page");
  });

  it.each(["en", "ar", "ms"] as const)(
    "includes full cart and unread counts in the link names in %s",
    (locale) => {
      fixture.cart = 125;
      fixture.unread = 103;
      render(nav(locale));
      const store = screen.getByRole("link", {
        name: `${translate(locale, "nav.store")}, ${translate(locale, "nav.cartItems", { count: 125 })}`,
      });
      const chats = screen.getByRole("link", {
        name: `${translate(locale, "nav.chats")}, ${translate(locale, "nav.unreadMessages", { count: 103 })}`,
      });
      expect(within(store).getByText("99+")).toBeVisible();
      expect(within(chats).getByText("99+")).toBeVisible();
      expect(store).toHaveAttribute("href", "/store");
      expect(chats).toHaveAttribute("href", "/chats");
    },
  );

  it("removes count descriptions when the current counts return to zero", () => {
    fixture.cart = 2;
    fixture.unread = 3;
    const { rerender } = render(nav("ar"));
    expect(
      screen.getByRole("link", {
        name: `${translate("ar", "nav.store")}, ${translate("ar", "nav.cartItems", { count: 2 })}`,
      }),
    ).toBeVisible();
    fixture.cart = 0;
    fixture.unread = 0;
    rerender(nav("ar"));
    expect(screen.getByRole("link", { name: translate("ar", "nav.store") })).toBeVisible();
    expect(screen.getByRole("link", { name: translate("ar", "nav.chats") })).toBeVisible();
  });

  it.each(["maintenance", "coming_soon"] as const)(
    "announces the localized %s state instead of a hidden count",
    (status) => {
      fixture.cart = 2;
      fixture.unread = 3;
      fixture.flags.store = unavailable("store", status);
      fixture.flags.chats = unavailable("chats", status);
      render(nav("ar"));
      const statusKey = status === "maintenance" ? "nav.statusMaintenance" : "nav.statusComingSoon";
      for (const accent of ["store", "chats"] as const) {
        const link = screen.getByRole("link", {
          name: `${translate("ar", `nav.${accent}`)}, ${translate("ar", statusKey)}`,
        });
        expect(link).toHaveAttribute("href", `/${accent}`);
        expect(within(link).queryByText(accent === "store" ? "2" : "3")).not.toBeInTheDocument();
      }
    },
  );

  it("keeps the server-rendered names localized before client-only counts and flags hydrate", () => {
    fixture.cart = 125;
    fixture.unread = 103;
    fixture.flags.store = unavailable("store", "maintenance");
    const container = document.createElement("div");
    container.innerHTML = renderToString(nav("ar"));
    const links = within(container).getAllByRole("link");
    expect(links).toHaveLength(7);
    PRIMARY_NAV_ITEMS.forEach((item, index) => {
      expect(links[index]).toHaveAccessibleName(translate("ar", `nav.${item.accent}`));
    });
  });

  it("retains the existing PDP suppression", () => {
    fixture.path = "/product/example";
    render(nav("ar"));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

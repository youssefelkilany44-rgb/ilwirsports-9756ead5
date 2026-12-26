#!/usr/bin/env python3
"""One-time patch: register /match-centre in routeTree.gen.ts, add the Home
button link and make /match-centre a public tab path. Idempotent; exits
non-zero when an anchor is missing so a partial patch never gets committed."""
import sys
from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"anchor '{label}' expected 1 occurrence, found {count}")
    return text.replace(old, new, 1)


def patch(path: Path, fn) -> None:
    original = path.read_text(encoding="utf-8")
    updated = fn(original)
    if updated == original:
        print(f"unchanged {path}")
    else:
        path.write_text(updated, encoding="utf-8")
        print(f"patched {path}")


def patch_route_tree(text: str) -> str:
    if "TabsMatchCentreRoute" in text:
        print("routeTree already has TabsMatchCentreRoute")
        return text
    text = replace_once(
        text,
        "import { Route as TabsDeenRouteImport } from './routes/_tabs.deen'\n",
        "import { Route as TabsDeenRouteImport } from './routes/_tabs.deen'\n"
        "import { Route as TabsMatchCentreRouteImport } from './routes/_tabs.match-centre'\n",
        "routeTree import",
    )
    text = replace_once(
        text,
        "const TabsDeenRoute = TabsDeenRouteImport.update({\n"
        "  id: '/deen',\n"
        "  path: '/deen',\n"
        "  getParentRoute: () => TabsRoute,\n"
        "} as any)\n",
        "const TabsDeenRoute = TabsDeenRouteImport.update({\n"
        "  id: '/deen',\n"
        "  path: '/deen',\n"
        "  getParentRoute: () => TabsRoute,\n"
        "} as any)\n"
        "const TabsMatchCentreRoute = TabsMatchCentreRouteImport.update({\n"
        "  id: '/match-centre',\n"
        "  path: '/match-centre',\n"
        "  getParentRoute: () => TabsRoute,\n"
        "} as any)\n",
        "routeTree const",
    )
    deen_route_line = "  '/deen': typeof TabsDeenRoute\n"
    if text.count(deen_route_line) != 2:
        raise SystemExit(
            f"anchor 'routeTree deen typeof' expected 2 occurrences, found {text.count(deen_route_line)}"
        )
    text = text.replace(
        deen_route_line,
        deen_route_line + "  '/match-centre': typeof TabsMatchCentreRoute\n",
    )
    text = replace_once(
        text,
        "  '/_tabs/deen': typeof TabsDeenRoute\n",
        "  '/_tabs/deen': typeof TabsDeenRoute\n"
        "  '/_tabs/match-centre': typeof TabsMatchCentreRoute\n",
        "routeTree byId",
    )
    manifest_block = "    | '/manifest.webmanifest'\n    | '/markets'\n"
    # fullPaths, to and ids unions all list the manifest route; only the first
    # two carry URL paths, so '/match-centre' goes there and the ids union gets
    # '/_tabs/match-centre' below.
    if text.count(manifest_block) != 3:
        raise SystemExit(
            f"anchor 'routeTree manifest/markets union' expected 3 occurrences, found {text.count(manifest_block)}"
        )
    text = text.replace(
        manifest_block,
        "    | '/manifest.webmanifest'\n"
        "    | '/match-centre'\n"
        "    | '/markets'\n",
        2,
    )
    text = replace_once(
        text,
        "    | '/_tabs/store'\n",
        "    | '/_tabs/store'\n"
        "    | '/_tabs/match-centre'\n",
        "routeTree ids union",
    )
    text = replace_once(
        text,
        "    '/_tabs/deen': {\n"
        "      id: '/_tabs/deen'\n"
        "      path: '/deen'\n"
        "      fullPath: '/deen'\n"
        "      preLoaderRoute: typeof TabsDeenRouteImport\n"
        "      parentRoute: typeof TabsRoute\n"
        "    }\n",
        "    '/_tabs/deen': {\n"
        "      id: '/_tabs/deen'\n"
        "      path: '/deen'\n"
        "      fullPath: '/deen'\n"
        "      preLoaderRoute: typeof TabsDeenRouteImport\n"
        "      parentRoute: typeof TabsRoute\n"
        "    }\n"
        "    '/_tabs/match-centre': {\n"
        "      id: '/_tabs/match-centre'\n"
        "      path: '/match-centre'\n"
        "      fullPath: '/match-centre'\n"
        "      preLoaderRoute: typeof TabsMatchCentreRouteImport\n"
        "      parentRoute: typeof TabsRoute\n"
        "    }\n",
        "routeTree FileRoutesByPath entry",
    )
    text = replace_once(
        text,
        "  TabsDeenRoute: typeof TabsDeenRoute\n",
        "  TabsDeenRoute: typeof TabsDeenRoute\n"
        "  TabsMatchCentreRoute: typeof TabsMatchCentreRoute\n",
        "routeTree TabsRouteChildren interface",
    )
    text = replace_once(
        text,
        "  TabsDeenRoute: TabsDeenRoute,\n",
        "  TabsDeenRoute: TabsDeenRoute,\n"
        "  TabsMatchCentreRoute: TabsMatchCentreRoute,\n",
        "routeTree TabsRouteChildren value",
    )
    return text


HOME_ANCHOR = (
    '              {t("home.discoveryMap")}\n'
    "            </Link>\n"
    "            <Link\n"
    '              to="/discover"'
)

HOME_LINK = (
    '              {t("home.discoveryMap")}\n'
    "            </Link>\n"
    "            <Link\n"
    '              to="/match-centre"\n'
    '              aria-label={locale === "ar" ? "المباريات والنتائج" : "Matches & Live Scores"}\n'
    '              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-[12px] font-bold tracking-[0.02em] text-pearl transition-colors hover:bg-gold/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold active:scale-[0.99]"\n'
    "            >\n"
    '              <Trophy className="h-3.5 w-3.5 text-gold" aria-hidden="true" />\n'
    '              {locale === "ar" ? "المباريات والنتائج" : "Matches & Live Scores"}\n'
    "            </Link>\n"
    "            <Link\n"
    '              to="/discover"'
)


def patch_home(text: str) -> str:
    if 'to="/match-centre"' in text:
        print("home already links to /match-centre")
        return text
    return replace_once(text, HOME_ANCHOR, HOME_LINK, "home hero link")


def patch_guard(text: str) -> str:
    if 'pathname === "/match-centre"' in text:
        print("tabs-auth-guard already lists /match-centre")
        return text
    text = replace_once(
        text,
        '    pathname === "/sessions" ||\n',
        '    pathname === "/sessions" ||\n    pathname === "/match-centre" ||\n',
        "guard isPublicTabPath",
    )
    text = replace_once(
        text,
        '    path === "/sessions" ||\n',
        '    path === "/sessions" ||\n    path === "/match-centre" ||\n',
        "guard isBrowseWithoutOnboardingPath",
    )
    return text


if __name__ == "__main__":
    root = Path.cwd()
    patch(root / "src/routeTree.gen.ts", patch_route_tree)
    patch(root / "src/routes/_tabs.index.tsx", patch_home)
    patch(root / "src/lib/tabs-auth-guard.ts", patch_guard)
    print("match-centre patch applied")

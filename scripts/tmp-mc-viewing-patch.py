from pathlib import Path


def patch(path: str, replacements: list[tuple[str, str, int]]) -> None:
    p = Path(path)
    s = p.read_text()
    for old, new, expected in replacements:
        count = s.count(old)
        assert count == expected, f"{path}: expected {expected} for {old!r}, got {count}"
        s = s.replace(old, new)
    p.write_text(s)


patch(
    "src/routes/admin.tsx",
    [
        (
            'CalendarDays, UserPlus, PlugZap } from "lucide-react";',
            'CalendarDays, UserPlus, PlugZap, Tv } from "lucide-react";',
            1,
        ),
        (
            '      { to: "/admin/competitions/new", label: "New Competition", icon: Plus },\n',
            '      { to: "/admin/competitions/new", label: "New Competition", icon: Plus },\n'
            '      { to: "/admin/match-viewing", label: "Match Viewing", icon: Tv },\n',
            1,
        ),
    ],
)

patch(
    "src/routeTree.gen.ts",
    [
        (
            "import { Route as AdminMembershipsRouteImport } from './routes/admin.memberships'",
            "import { Route as AdminMatchViewingRouteImport } from './routes/admin.match-viewing'\n"
            "import { Route as AdminMembershipsRouteImport } from './routes/admin.memberships'",
            1,
        ),
        (
            "const AdminMembershipsRoute = AdminMembershipsRouteImport.update({",
            "const AdminMatchViewingRoute = AdminMatchViewingRouteImport.update({\n"
            "  id: '/match-viewing',\n"
            "  path: '/match-viewing',\n"
            "  getParentRoute: () => AdminRoute,\n"
            "} as any)\n"
            "const AdminMembershipsRoute = AdminMembershipsRouteImport.update({",
            1,
        ),
        (
            "  '/admin/memberships': typeof AdminMembershipsRoute",
            "  '/admin/match-viewing': typeof AdminMatchViewingRoute\n"
            "  '/admin/memberships': typeof AdminMembershipsRoute",
            3,
        ),
        (
            "    | '/admin/memberships'",
            "    | '/admin/match-viewing'\n"
            "    | '/admin/memberships'",
            3,
        ),
        (
            "    '/admin/memberships': {\n"
            "      id: '/admin/memberships'\n"
            "      path: '/memberships'\n"
            "      fullPath: '/admin/memberships'\n"
            "      preLoaderRoute: typeof AdminMembershipsRouteImport\n"
            "      parentRoute: typeof AdminRoute\n"
            "    }",
            "    '/admin/match-viewing': {\n"
            "      id: '/admin/match-viewing'\n"
            "      path: '/match-viewing'\n"
            "      fullPath: '/admin/match-viewing'\n"
            "      preLoaderRoute: typeof AdminMatchViewingRouteImport\n"
            "      parentRoute: typeof AdminRoute\n"
            "    }\n"
            "    '/admin/memberships': {\n"
            "      id: '/admin/memberships'\n"
            "      path: '/memberships'\n"
            "      fullPath: '/admin/memberships'\n"
            "      preLoaderRoute: typeof AdminMembershipsRouteImport\n"
            "      parentRoute: typeof AdminRoute\n"
            "    }",
            1,
        ),
        (
            "  AdminMembershipsRoute: typeof AdminMembershipsRoute",
            "  AdminMatchViewingRoute: typeof AdminMatchViewingRoute\n"
            "  AdminMembershipsRoute: typeof AdminMembershipsRoute",
            1,
        ),
        (
            "  AdminMembershipsRoute: AdminMembershipsRoute,",
            "  AdminMatchViewingRoute: AdminMatchViewingRoute,\n"
            "  AdminMembershipsRoute: AdminMembershipsRoute,",
            1,
        ),
    ],
)

print("patched admin.tsx and routeTree.gen.ts")

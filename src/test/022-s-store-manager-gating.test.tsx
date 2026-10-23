import React from "react";
import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AdminRouteGate } from "@/lib/admin-route-gate";

afterEach(() => cleanup());

const protectedStoreRoutes = [
  {
    file: "src/routes/admin.store.mcp-control.tsx",
    serverFn: "getMcpControl",
  },
  {
    file: "src/routes/admin.store.mcp-audit.tsx",
    serverFn: "listMcpAdminAudit",
  },
];

describe("S T013 store manager admin route gate", () => {
  it("shows an access-denied notice and hides protected content for store_manager", () => {
    render(
      <AdminRouteGate allowed={false} surface="MCP Control Tower">
        <div data-testid="protected-mcp-data">private admin data</div>
      </AdminRouteGate>,
    );

    expect(screen.getByRole("alert").textContent).toMatch(/Access denied — admin role required/i);
    expect(screen.queryByTestId("protected-mcp-data")).toBeNull();
  });

  it("keeps protected content available to an allowed admin", () => {
    render(
      <AdminRouteGate allowed={true} surface="MCP Control Tower">
        <div data-testid="protected-mcp-data">private admin data</div>
      </AdminRouteGate>,
    );

    expect(screen.getByTestId("protected-mcp-data").textContent).toBe("private admin data");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows denial if the server role recheck fails after route loading", () => {
    render(
      <AdminRouteGate
        allowed={true}
        error={new Error("Admin access required")}
        surface="MCP Control Tower"
      >
        <div data-testid="protected-mcp-data">private admin data</div>
      </AdminRouteGate>,
    );

    expect(screen.getByRole("alert").textContent).toMatch(/Access denied — admin role required/i);
    expect(screen.queryByTestId("protected-mcp-data")).toBeNull();
  });

  it.each(protectedStoreRoutes)(
    "$file runs the shared denial gate before loading protected data and keeps server authority",
    ({ file, serverFn }) => {
      const source = fs.readFileSync(file, "utf8");

      expect(source).toContain("checkAdminRouteAccess");
      expect(source).toContain("beforeLoad: async () => ({");
      expect(source).toContain("adminRouteAccess: await checkAdminRouteAccess()");
      expect(source).toContain("Route.useRouteContext()");
      expect(source).toContain("enabled: adminRouteAccess.allowed");
      expect(source).toContain("isAdminDenied");
      expect(source).toMatch(/<AdminRouteGate\s+allowed=\{adminRouteAccess\.allowed\}/);
      expect(source).toContain(`const ${serverFn} = createServerFn`);
      expect(source).toContain(".middleware([requireSupabaseAuth])");
      expect(source).toContain('_role: "admin"');
      expect(source).toContain('new Error("Admin access required")');
    },
  );
});

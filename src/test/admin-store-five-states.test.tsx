import { describe, expect, it, vi, afterEach } from "vitest";
import fs from "node:fs";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

afterEach(() => {
  cleanup();
});

describe("S-P04 Store Admin Surfaces 5 Distinct States (FR-056 & Constitution Principle V)", () => {
  describe("Static Source Code Contract Verification", () => {
    it("admin.store.collections.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.collections.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-collections"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.products.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.products.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-products"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.homepage.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.homepage.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-homepage"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.offers.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.offers.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-offers"');
      expect(src).toContain("error={list.error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.versions.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.versions.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-versions"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.audit-trail.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.audit-trail.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-audit-trail"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.audit-events.$productId.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.audit-events.$productId.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-audit-events"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.preview.order.$id.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.preview.order.$id.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-preview-order"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.store.tsx InventoryMatrix integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.store.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-store-inventory"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.orders.tsx integrates StoreAdminSurfaceState with 5 states", () => {
      const src = fs.readFileSync("src/routes/admin.orders.tsx", "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('surfaceId="admin-orders"');
      expect(src).toContain("error={error}");
      expect(src).toContain("onRetry=");
    });

    it("admin.orders.$id.tsx implements 5 distinct states with matching testids", () => {
      const src = fs.readFileSync("src/routes/admin.orders.$id.tsx", "utf8");
      expect(src).toContain('data-testid="admin-order-detail-loading"');
      expect(src).toContain('data-testid="admin-order-detail-restricted"');
      expect(src).toContain('data-testid="admin-order-detail-failed"');
      expect(src).toContain('data-testid="admin-order-detail-empty"');
      expect(src).toContain('data-testid="admin-order-detail-success"');
      expect(src).toContain("Couldn't load order");
    });
  });

  describe("StoreAdminSurfaceState Component Runtime Behavior", () => {
    it("renders loading state with correct testid", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={true}
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-loading")).toBeDefined();
      expect(screen.getByText("Loading Test Catalog…")).toBeDefined();
      expect(screen.queryByTestId("test-surface-success")).toBeNull();
    });

    it("renders restricted state when isRestricted is true", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          isRestricted={true}
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-restricted")).toBeDefined();
      expect(screen.getByText(/Access denied — admin role required/i)).toBeDefined();
      expect(screen.queryByTestId("test-surface-success")).toBeNull();
    });

    it("renders restricted state when error indicates admin access required", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          error={new Error("Admin access required: caller lacks role")}
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-restricted")).toBeDefined();
      expect(screen.getByText(/Access denied — admin role required/i)).toBeDefined();
    });

    it("renders failed state with alert role, error message and retry button", () => {
      const retryMock = vi.fn();
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          error={new Error("Database connection timed out")}
          onRetry={retryMock}
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      const failedEl = screen.getByTestId("test-surface-failed");
      expect(failedEl).toBeDefined();
      expect(failedEl.getAttribute("role")).toBe("alert");
      expect(screen.getByText("Couldn't load Test Catalog")).toBeDefined();
      expect(screen.getByText("Database connection timed out")).toBeDefined();

      const retryBtn = screen.getByRole("button", { name: /Retry/i });
      fireEvent.click(retryBtn);
      expect(retryMock).toHaveBeenCalledTimes(1);
    });

    it("NEGATIVE CONTROL (Constitution Principle V): error is NEVER swallowed as empty state", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          error={new Error("Server error 500")}
          isEmpty={true}
          emptyTitle="No items found"
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-failed")).toBeDefined();
      expect(screen.queryByTestId("test-surface-empty")).toBeNull();
      expect(screen.queryByText("No items found")).toBeNull();
    });

    it("renders empty state when isEmpty is true and no error", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          isEmpty={true}
          emptyTitle="No products in catalog"
          emptyMessage="Add your first drop to begin selling."
        >
          <div>Content</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-empty")).toBeDefined();
      expect(screen.getByText("No products in catalog")).toBeDefined();
      expect(screen.getByText("Add your first drop to begin selling.")).toBeDefined();
      expect(screen.queryByTestId("test-surface-success")).toBeNull();
    });

    it("renders success state with children when active and loaded", () => {
      render(
        <StoreAdminSurfaceState
          surfaceId="test-surface"
          surfaceName="Test Catalog"
          isLoading={false}
          isEmpty={false}
        >
          <div data-testid="actual-catalog">Active Products Grid</div>
        </StoreAdminSurfaceState>,
      );
      expect(screen.getByTestId("test-surface-success")).toBeDefined();
      expect(screen.getByTestId("actual-catalog")).toBeDefined();
      expect(screen.getByText("Active Products Grid")).toBeDefined();
      expect(screen.queryByTestId("test-surface-failed")).toBeNull();
      expect(screen.queryByTestId("test-surface-empty")).toBeNull();
    });
  });
});

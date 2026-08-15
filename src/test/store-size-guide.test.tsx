import { describe, expect, it, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React, { useState, useRef } from "react";
import {
  SizeGuideDialog,
  SizeGuideTrigger,
  parseSizeChart,
} from "@/components/store/SizeGuideDialog";

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string | number>) => {
      if (!values) return key;
      let out = key;
      for (const [k, v] of Object.entries(values)) {
        out += ` [${k}:${v}]`;
      }
      return out;
    },
  }),
}));

afterEach(() => {
  cleanup();
});

function TestHarness({
  metadata,
  availableSizes = [],
}: {
  metadata?: Record<string, unknown> | null;
  availableSizes?: string[];
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <div>
      <SizeGuideTrigger buttonRef={triggerRef} onClick={() => setOpen(true)} />
      <SizeGuideDialog
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        rawMetadata={metadata}
        availableSizes={availableSizes}
      />
    </div>
  );
}

describe("SizeGuideDialog & parser", () => {
  describe("parseSizeChart runtime validator", () => {
    it("parses valid size chart with headers and rows verbatim", () => {
      const valid = {
        headers: ["Size", "Chest (cm)", "Length (cm)"],
        rows: [
          ["S", "96", "70"],
          ["M", "102", "72"],
          ["L", "108", "74"],
        ],
        title: "Official Jersey Chart",
        note: "*All measurements are approximate",
      };
      const parsed = parseSizeChart(valid);
      expect(parsed).toEqual(valid);
    });

    it("accepts numeric row cells and preserves them as strings", () => {
      const valid = {
        headers: ["Size", "Chest", "Length"],
        rows: [
          ["S", 96, 70],
          ["M", 102, 72],
        ],
      };
      const parsed = parseSizeChart(valid);
      expect(parsed).toEqual({
        headers: ["Size", "Chest", "Length"],
        rows: [
          ["S", "96", "70"],
          ["M", "102", "72"],
        ],
      });
    });

    it("rejects malformed metadata gracefully without throwing", () => {
      expect(parseSizeChart(null)).toBeNull();
      expect(parseSizeChart(undefined)).toBeNull();
      expect(parseSizeChart("string")).toBeNull();
      expect(parseSizeChart([])).toBeNull();
      expect(parseSizeChart({})).toBeNull();
      expect(parseSizeChart({ headers: [] })).toBeNull();
      expect(parseSizeChart({ headers: ["Size"], rows: [] })).toBeNull();
      // Row length mismatch
      expect(
        parseSizeChart({
          headers: ["Size", "Chest"],
          rows: [["S", "96", "70"]],
        }),
      ).toBeNull();
      // Non-primitive cell
      expect(
        parseSizeChart({
          headers: ["Size"],
          rows: [[{ complex: true }]],
        }),
      ).toBeNull();
    });
  });

  describe("SizeGuideDialog presentation", () => {
    it("(a) renders size chart table verbatim from valid metadata", () => {
      const metadata = {
        size_chart: {
          headers: ["Size", "Chest (cm)", "Length (cm)"],
          rows: [
            ["S", "96", "70"],
            ["M", "102", "72"],
          ],
          title: "Jersey Measurement Table",
          note: "Measured flat across garment",
        },
      };

      render(<TestHarness metadata={metadata} />);
      const trigger = screen.getByRole("button", { name: /store\.sizeGuide\.trigger/i });
      fireEvent.click(trigger);

      expect(screen.getByTestId("size-guide-dialog")).toBeInTheDocument();
      expect(screen.getByText("Jersey Measurement Table")).toBeInTheDocument();
      expect(screen.getByText("Measured flat across garment")).toBeInTheDocument();

      const table = screen.getByTestId("size-chart-table");
      expect(table).toBeInTheDocument();
      expect(screen.getByText("Chest (cm)")).toBeInTheDocument();
      expect(screen.getByText("Length (cm)")).toBeInTheDocument();
      expect(screen.getByText("96")).toBeInTheDocument();
      expect(screen.getByText("102")).toBeInTheDocument();
    });

    it("(b) renders measurement tips fallback when metadata is absent", () => {
      render(<TestHarness metadata={null} availableSizes={["S", "M", "L", "XL"]} />);
      const trigger = screen.getByRole("button", { name: /store\.sizeGuide\.trigger/i });
      fireEvent.click(trigger);

      expect(screen.getByTestId("size-guide-dialog")).toBeInTheDocument();
      expect(screen.queryByTestId("size-chart-table")).not.toBeInTheDocument();

      // Measurement instructions fallback
      expect(screen.getByText("store.sizeGuide.howToMeasure")).toBeInTheDocument();
      expect(screen.getByText("store.sizeGuide.measureChest")).toBeInTheDocument();
      expect(screen.getByText("store.sizeGuide.measureLength")).toBeInTheDocument();
      expect(screen.getByText("store.sizeGuide.fitTipsBody")).toBeInTheDocument();

      // Derived available sizes
      expect(screen.getByText(/S, M, L, XL/i)).toBeInTheDocument();
    });

    it("(c) malformed metadata gracefully falls back to guidance panel without crashing", () => {
      const malformedMetadata = {
        size_chart: {
          headers: ["Size", "Chest"],
          rows: [["S"]], // Length mismatch
        },
      };

      render(<TestHarness metadata={malformedMetadata} availableSizes={[]} />);
      const trigger = screen.getByRole("button", { name: /store\.sizeGuide\.trigger/i });
      fireEvent.click(trigger);

      expect(screen.getByTestId("size-guide-dialog")).toBeInTheDocument();
      expect(screen.queryByTestId("size-chart-table")).not.toBeInTheDocument();
      expect(screen.getByText(/store\.sizeGuide\.howToMeasure/i)).toBeInTheDocument();
      expect(screen.getByText(/store\.sizeGuide\.referSelector/i)).toBeInTheDocument();
    });

    it("(d) a11y: accessible name, Esc closes dialog, focus restored to trigger", async () => {
      render(<TestHarness metadata={null} />);
      const trigger = screen.getByRole("button", { name: /store\.sizeGuide\.trigger/i });
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      fireEvent.click(trigger);

      const dialog = await screen.findByRole("dialog");
      expect(dialog).toBeInTheDocument();
      // Accessible name via DialogTitle
      expect(screen.getByText(/store\.sizeGuide\.title/i)).toBeInTheDocument();

      // Pressing Escape closes dialog
      fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      // Focus restored to trigger
      await waitFor(() => {
        expect(document.activeElement).toBe(trigger);
      });
    });
  });
});

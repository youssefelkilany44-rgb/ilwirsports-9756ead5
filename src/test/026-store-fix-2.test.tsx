/**
 * Spec 026 T072 (store audit finding 2) — a failed rewards read must say so.
 *
 * The page keeps the last numbers it loaded, which is the right thing to do; what
 * it must not do is let a shopper believe those numbers are current. The banner
 * therefore has two honest states: "couldn't refresh, these are the last numbers"
 * when something is on screen, and "couldn't load" when nothing is.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RewardsLoadError } from "@/components/rewards/RewardsLoadError";

afterEach(() => cleanup());

describe("026 T072 RewardsLoadError", () => {
  it("says the numbers on screen are the last ones loaded when a refresh fails", () => {
    render(<RewardsLoadError stale onRetry={() => {}} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/couldn't refresh your rewards/i);
    expect(alert).toHaveTextContent(/last numbers/i);
  });

  it("says the load failed when there is nothing on screen yet", () => {
    render(<RewardsLoadError stale={false} onRetry={() => {}} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/couldn't load your rewards/i);
    expect(alert).not.toHaveTextContent(/last numbers/i);
  });

  it("offers a retry that calls back once", () => {
    const onRetry = vi.fn();
    render(<RewardsLoadError stale onRetry={onRetry} />);
    const retry = screen.getByRole("button", { name: /try again/i });
    expect(retry.className).toContain("min-h-11");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("026 T072 the rewards page shows it on a failed read", () => {
  const source = readFileSync(resolve(process.cwd(), "src/routes/rewards.tsx"), "utf8");

  it("destructures isError and refetch from the rewards query", () => {
    expect(source).toMatch(/const\s*\{[^}]*isError[^}]*\}\s*=\s*useQuery/);
    expect(source).toMatch(/const\s*\{[^}]*refetch[^}]*\}\s*=\s*useQuery/);
  });

  it("renders the banner with the stale flag and the refetch handler", () => {
    expect(source).toContain("RewardsLoadError");
    expect(source).toContain("stale={!!data}");
    expect(source).toMatch(/onRetry=\{\(\)\s*=>\s*void\s*refetch\(\)\}/);
  });
});

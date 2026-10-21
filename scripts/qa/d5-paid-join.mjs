#!/usr/bin/env node
/**
 * 022 / lane SE / T024 — paid-session journey runner (Phase D tool).
 *
 * Covers the path that has never been exercised end to end:
 *   QR receipt upload -> host approves -> refund on a paid seat -> waitlist promote
 *   -> leave -> QR check-in.
 *
 * Phase B contract: this file may only PRINT its plan. It refuses to drive a
 * browser without --run, and --run refuses unless PHASE_D=1, so no lane can turn
 * a paid-session journey into live traffic by accident.
 *
 * Sandbox only. It never types a card, never opens HitPay, and never prints a
 * credential — it reads storage states from disk (D:/qa-auth/*.json) and only
 * reports which ones exist.
 */
import { existsSync } from "node:fs";

const STEPS = [
  { id: "S1", name: "open the paid session as a player", needs: ["player"], asserts: "price and seats remaining are visible, not a spinner" },
  { id: "S2", name: "join and land on the payment step", needs: ["player"], asserts: "the seat is held (pending), the amount equals the session fee" },
  { id: "S3", name: "upload a QR receipt", needs: ["player"], asserts: "the upload is accepted and the host sees a pending claim" },
  { id: "S4", name: "host approves the claim", needs: ["host"], asserts: "the seat becomes confirmed and the player is notified" },
  { id: "S5", name: "host refunds the paid seat", needs: ["host"], asserts: "the refund is capped at the captured amount (022 T016) and the seat frees" },
  { id: "S6", name: "waitlist promote", needs: ["host", "player2"], asserts: "the first waiter is promoted when a seat frees, once only" },
  { id: "S7", name: "player leaves", needs: ["player"], asserts: "leave is allowed before kick-off and the seat returns to the pool" },
  { id: "S8", name: "QR check-in", needs: ["player", "host"], asserts: "the rotating code validates attendance and awards XP once" },
];

const STATES = { player: "player.json", host: "admin.json", player2: "player_b.json" };
const AUTH_DIR = process.env.QA_AUTH_DIR ?? "D:/qa-auth";

function parseArgs(argv) {
  return { dry: argv.includes("--dry"), run: argv.includes("--run") };
}

function report() {
  const missing = [];
  console.log("PAID-SESSION JOURNEY (sandbox) — planned steps\n");
  for (const step of STEPS) {
    const states = step.needs.map((who) => {
      const file = `${AUTH_DIR}/${STATES[who] ?? `${who}.json`}`;
      const ok = existsSync(file);
      if (!ok) missing.push(file);
      return `${who}:${ok ? "ok" : "MISSING"}`;
    });
    console.log(`  ${step.id}  ${step.name.padEnd(38)} [${states.join(" ")}]`);
    console.log(`       asserts: ${step.asserts}`);
  }
  console.log(`\n${STEPS.length} steps. Sandbox only. No card is ever typed; no HitPay page is opened.`);
  if (missing.length) {
    console.log(`\nStorage states missing (${missing.length}): ${[...new Set(missing)].join(", ")}`);
    console.log("Re-mint them with scripts/qa/mint-auth-state.mjs before --run.");
  }
  return missing.length === 0;
}

const args = parseArgs(process.argv.slice(2));
const ready = report();

if (args.run) {
  if (process.env.PHASE_D !== "1") {
    console.error("\nREFUSED: --run needs PHASE_D=1. Phase B prints the plan only.");
    process.exit(2);
  }
  if (!ready) {
    console.error("\nREFUSED: storage states are missing.");
    process.exit(3);
  }
  console.error("\nPhase D runner body is not in this file yet — T024 delivers the plan and the guard.");
  process.exit(4);
}

process.exit(ready ? 0 : 1);

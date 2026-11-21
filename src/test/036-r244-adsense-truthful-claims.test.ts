import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R244: AdSense landing pages must not overpromise", () => {
  it("does not claim every host is verified when public host states vary", () => {
    const page = read("src/routes/find-sports-partner-malaysia.tsx");
    expect(page).not.toMatch(
      /All hosts are verified|Every session host is verified|Verified hosts/,
    );
    expect(page).not.toContain("Every public session on ILWIR is open to join");
    expect(page).toContain(
      "Joining depends on capacity, host rules and any eligibility requirements.",
    );
    expect(page).toContain("Verification and reviews vary between hosts");
  });

  it("does not promise automatic padel matchmaking or instant availability", () => {
    const page = read("src/routes/padel-malaysia.tsx");
    expect(page).not.toMatch(
      /Auto-matched fours|we'll pair you|we'll match you|join one tonight|Find a court tonight/,
    );
    expect(page).toContain("teammates are not automatically assigned");
    expect(page).toContain("availability varies by city and date");
  });

  it("never presents a static city-list as proof of active hosts", () => {
    const component = read("src/components/seo/SportLanding.tsx");
    expect(component).not.toContain("Active {sport.toLowerCase()} hosts and clubs");
    expect(component).toContain("Listings depend on hosts");
    expect(component).toContain("may not be available in every city or on every date");
  });
});

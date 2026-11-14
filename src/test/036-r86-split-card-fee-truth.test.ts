import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolveCardFeeMode } from "@/lib/sessions/split-card-fee-display";
import { buildSessionChips } from "@/components/sessions/SessionChips";

describe("Spec036 A106 — no contradictory flat fee on split-priced session cards", () => {
  it("preserves the original flat fee when a Football or Futsal session never opted in", () => {
    expect(resolveCardFeeMode({
      sportName: "Football", isPending: false, isError: false, tiers: null,
    })).toBe("flat");
    expect(resolveCardFeeMode({
      sportName: "Futsal", isPending: false, isError: false, tiers: null,
    })).toBe("flat");
    const chips=buildSessionChips({sport:"Football",fee_cents:1800,currency:"MYR"});
    expect(chips.find(c=>c.group==="payment"&&c.label==="MYR 18.00")).toBeTruthy();
  });
  it("hides legacy money while loading, and on failed or malformed pricing reads", () => {
    expect(resolveCardFeeMode({
      sportName:"Football",isPending:true,isError:false,tiers:undefined,
    })).toBe("checking");
    expect(resolveCardFeeMode({
      sportName:"Football",isPending:false,isError:true,tiers:undefined,
    })).toBe("unavailable");
    expect(resolveCardFeeMode({
      sportName:"Football",isPending:false,isError:false,tiers:[],
    })).toBe("unavailable");
  });
  it("uses one authoritative package strip for fully configured opted-in split mode", () => {
    expect(resolveCardFeeMode({
      sportName:"Football",isPending:false,isError:false,
      tiers:[{halves:1,label:"1H",cents:700},{halves:2,label:"2H",cents:1300},{halves:3,label:"FULL",cents:1800}],
    })).toBe("split");
    const src=readFileSync("src/components/cards/PremiumSessionCard.tsx","utf8");
    expect(src).toContain('hideGroups={cardFeeMode !== "flat" ? ["payment"] : undefined}');
    expect(src).toContain('cardFeeMode === "split" && splitCardPrices');
    expect(src).toContain('data-split-halves-card-prices');
    expect(src).toContain('split-halves-fee-unavailable');
  });
  it("never suppresses the flat fee for unrelated sports", () => {
    expect(resolveCardFeeMode({
      sportName:"Badminton",isPending:true,isError:false,tiers:[],
    })).toBe("flat");
  });
});

import { describe, expect, it } from "vitest";
import { friendlyError } from "@/lib/friendly-error";

describe("join error guidance", () => {
  it("guides incomplete profiles without exposing database details", () => {
    expect(
      friendlyError(
        new Error("Set your category in your profile to join this session"),
        "join this session",
      ),
    ).toEqual({
      kind: "profile",
      title: "Finish your player profile",
      description: "Add the requested player detail, then return here to join.",
    });
  });

  it("explains audience restrictions and locked joins", () => {
    expect(friendlyError(new Error("This session is for men only"))).toMatchObject({
      kind: "restricted",
    });
    expect(friendlyError(new Error("This session has a player restriction"))).toMatchObject({
      kind: "restricted",
    });
    expect(friendlyError(new Error("Joins are locked for this session"))).toMatchObject({
      kind: "locked",
    });
  });
});

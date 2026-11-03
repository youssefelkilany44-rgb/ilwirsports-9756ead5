import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const route = readFileSync(resolve(process.cwd(), "src/routes/sessions.$sessionId.tsx"), "utf8");
const leaveBody = route.slice(route.indexOf("async function doLeave()"), route.indexOf("async function doCancel()"));
const lineupBlock = route.slice(route.indexOf("<SessionLineupBlock"), route.indexOf("<TeamSheetDrawer"));
const duaBlock = route.slice(route.indexOf("<DuaBeforeLeavingModal"), route.indexOf("<AddPhoneToJoinSheet"));

describe("028 join repair: session detail join and leave outcomes", () => {
  it("routes an unjoined pitch choice through the intention sheet before opening join mode", () => {
    expect(lineupBlock).toContain("onPick={handleLineupPick}");
    expect(route).toMatch(/function handleLineupPick\(teamIndex: number, slot: string\)[\s\S]*?lineupJoinEligible[\s\S]*?setPendingJoinPick\([\s\S]*?setShowDua\(true\)/);
    expect(duaBlock).toContain("onConfirm={confirmJoinIntent}");
    expect(route).toMatch(/async function confirmJoinIntent\(\)[\s\S]*?lineupJoinEligible[\s\S]*?openPicker\("join", initial\)[\s\S]*?return;[\s\S]*?await doJoin\(\)/);
  });

  it("validates leave outcomes before success and refreshes after refusal or uncertainty", () => {
    expect(leaveBody).toContain("qc.getQueryData<any>(sessionQueryKey)");
    expect(leaveBody).toContain("qc.setQueryData(sessionQueryKey");
    expect(leaveBody).toMatch(/const result = \(await leave\(/);
    expect(leaveBody).toMatch(/result\?\.ok !== true/);
    expect(leaveBody).toMatch(/kicked/);
    expect(leaveBody).toMatch(/attended/);
    expect(leaveBody.indexOf("toast.success")).toBeGreaterThan(leaveBody.indexOf("result?.ok !== true"));
    expect(leaveBody).toMatch(/qc\.invalidateQueries\(\{ queryKey: \["session", sessionId\] \}\)/);
    expect(leaveBody).toMatch(/qc\.invalidateQueries\(\{ queryKey: \["session-lineup", sessionId\] \}\)/);
    expect(route).toMatch(/spotLabel=\{`[\s\S]*?lineupSlotLabel\(/);
  });
});

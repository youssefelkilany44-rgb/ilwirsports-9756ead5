// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const preview=readFileSync("src/components/sessions/PublicSessionPreview.tsx","utf8");
const session=readFileSync("src/routes/session.$slug.tsx","utf8");
const join=readFileSync("src/routes/join.$slug.tsx","utf8");
const login=readFileSync("src/routes/login.tsx","utf8");

describe("Spec036 R218 no-dead-end premium sign-in",()=>{
  it("renders a native server-side login anchor instead of a hydration-only button",()=>{
    expect(preview).toContain('<Link\n            to="/login"');
    expect(preview).toContain('search={{ redirect: redirectPath } as never}');
    expect(preview).toContain('{kind === "join" ? "Sign in to join" : "Sign in to open"}');
    expect(preview).not.toContain('onClick={() => navigate({ to: "/login"');
    expect(preview).not.toContain('import { Link, useNavigate }');
    expect(preview).toContain('className="mt-3 block w-full');
    expect(preview).toContain("text-center");
  });
  it("preserves invite-bearing session return path in the anchor",()=>{
    expect(session).toContain("encodeURIComponent(invite)");
    expect(session).toContain('redirectPath={returnPath}');
    expect(session).toContain('stashDeepLink({ kind: "session", slug, href: returnPath })');
    expect(session).toContain('search={invite ? { invite } : {}}');
    expect(preview).toContain("href={redirectPath}");
  });
  it("keeps join and session labels distinct while resolving the same real login route",()=>{
    expect(join).toContain('kind="join"');
    expect(session).toContain('kind="session"');
    expect(login).toContain('"/login"');
    expect(preview).toContain('to="/login"');
    expect(preview).toContain('to="/sessions"');
  });
  it("does not replace auth/onboarding/payment authority with a direct join action",()=>{
    expect(preview).not.toContain("joinSession(");
    expect(preview).not.toContain("submitPayment(");
    expect(preview).not.toContain("supabaseAdmin");
    expect(preview).not.toContain("localStorage.setItem");
  });
});

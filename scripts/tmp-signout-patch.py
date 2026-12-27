#!/usr/bin/env python3
import sys
from pathlib import Path


def patch(path, edits):
    p = Path(path)
    text = p.read_text(encoding="utf-8")
    for i, (old, new) in enumerate(edits):
        count = text.count(old)
        if count != 1:
            print(f"FAILED {path} edit {i}: occurrences={count} old={old[:140]!r}")
            sys.exit(1)
        text = text.replace(old, new, 1)
    p.write_text(text, encoding="utf-8")
    print(f"patched {path} ({len(edits)} edits)")


# 1) Deliberate sign-out marks the session, so no "session expired" sheet shows
patch(
    "src/lib/auth-signout.ts",
    [
        (
            "export async function signOutClient(): Promise<void> {\n  try {\n    await supabase.auth.signOut();",
            "export async function signOutClient(): Promise<void> {\n  try {\n    // Mark the sign-out as deliberate (same flag as signOutEverywhere) so any\n    // 401 fired by an in-flight query is not shown as \"your session expired\".\n    window.sessionStorage.setItem(\"ilwir:signed-out\", \"1\");\n  } catch {\n    // Storage blocked (private mode): the public-route check still applies.\n  }\n  try {\n    await supabase.auth.signOut();",
        ),
    ],
)

# 2) Auth-lapse handler: ignore the expected 401s right after a deliberate sign-out
patch(
    "src/routes/__root.tsx",
    [
        (
            "        const { supabase } = supabaseMod;\n        const { clearAuthLapse } = authLapseMod;\n        const { data: refreshed } = await supabase.auth.refreshSession();",
            "        const { supabase } = supabaseMod;\n        const { clearAuthLapse } = authLapseMod;\n        // A deliberate sign-out clears the token first; any 401 that lands in\n        // the same tick (an in-flight badge or profile query) is expected.\n        // Never show the \"session expired\" sheet for it.\n        try {\n          if (window.sessionStorage.getItem(\"ilwir:signed-out\") === \"1\") {\n            clearAuthLapse();\n            return;\n          }\n        } catch {\n          // Storage blocked: fall through to the normal refresh path.\n        }\n        const { data: refreshed } = await supabase.auth.refreshSession();",
        ),
        (
            "        const { data } = supabase.auth.onAuthStateChange((event) => {\n          if (event === \"SIGNED_IN\" || event === \"TOKEN_REFRESHED\") {",
            "        const { data } = supabase.auth.onAuthStateChange((event) => {\n          if (event === \"SIGNED_IN\") {\n            // A new session ends the \"just signed out\" window so a real lapse\n            // later still gets the sign-in sheet.\n            try {\n              window.sessionStorage.removeItem(\"ilwir:signed-out\");\n            } catch {\n              // Storage blocked: nothing to clear.\n            }\n          }\n          if (event === \"SIGNED_IN\" || event === \"TOKEN_REFRESHED\") {",
        ),
    ],
)

# 3) Unread badge RPC: never fire without a session (answered 401 after sign-out)
patch(
    "src/hooks/use-chats-unread-total.ts",
    [
        (
            "    queryFn: () => readForActor(uid ?? null, async () => {\n      if (!uid) throw new Error(\"Authentication required\");\n      const { data, error } = await (supabase as any).rpc(\"get_my_chat_unreads\");",
            "    queryFn: () => readForActor(uid ?? null, async () => {\n      if (!uid) throw new Error(\"Authentication required\");\n      // A sign-out clears the token before React drops the uid; a refetch in\n      // that gap must not send an anonymous RPC (it answered 401 in logs).\n      try {\n        const { data: sessionData } = await supabase.auth.getSession();\n        if (!sessionData?.session) return { actor_id: uid, rows: [] };\n      } catch {\n        return { actor_id: uid, rows: [] };\n      }\n      const { data, error } = await (supabase as any).rpc(\"get_my_chat_unreads\");",
        ),
    ],
)

# 4) Profile: sign-out reachable at the top (two-tap armed button), no bottom highlight state
patch(
    "src/routes/_tabs.profile.tsx",
    [
        (
            "  const signOutSectionRef = useRef<HTMLDivElement | null>(null);\n  const signOutButtonRef = useRef<HTMLButtonElement | null>(null);\n  const [highlightSignOut, setHighlightSignOut] = useState(false);\n\n  const scrollToSignOut = () => {\n    const reduced =\n      typeof window !== \"undefined\" &&\n      window.matchMedia?.(\"(prefers-reduced-motion: reduce)\").matches;\n    signOutSectionRef.current?.scrollIntoView({\n      behavior: reduced ? \"auto\" : \"smooth\",\n      block: \"center\",\n    });\n    signOutButtonRef.current?.focus({ preventScroll: true });\n    setHighlightSignOut(true);\n    window.setTimeout(() => setHighlightSignOut(false), 1500);\n  };\n\n  const signOut = async () => {\n    await signOutClient();\n    // replace: Back must not bounce through /profile into the guard again\n    navigate({ to: \"/login\", replace: true });\n  };",
            "  const signOutSectionRef = useRef<HTMLDivElement | null>(null);\n  const signOutButtonRef = useRef<HTMLButtonElement | null>(null);\n  // Header sign-out is one tap away at the top of the page. It arms on the\n  // first tap (\"Sign out\") and signs out on the second, so a stray tap on\n  // the icon never ends the session.\n  const [confirmHeaderSignOut, setConfirmHeaderSignOut] = useState(false);\n\n  useEffect(() => {\n    if (!confirmHeaderSignOut) return;\n    const timer = window.setTimeout(() => setConfirmHeaderSignOut(false), 3500);\n    return () => window.clearTimeout(timer);\n  }, [confirmHeaderSignOut]);\n\n  const signOut = async () => {\n    setConfirmHeaderSignOut(false);\n    await signOutClient();\n    // replace: Back must not bounce through /profile into the guard again\n    navigate({ to: \"/login\", replace: true });\n  };",
        ),
        (
            "        <button\n          type=\"button\"\n          data-testid=\"profile-header-logout-jump\"\n          onClick={scrollToSignOut}\n          aria-label={t(\"profile.action.scrollToSignOut\")}\n          className=\"grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-rose-400/50 hover:text-rose-300\"\n        >\n          <LogOut className=\"h-4 w-4\" />\n        </button>",
            "        <button\n          type=\"button\"\n          data-testid=\"profile-header-signout\"\n          onClick={() => {\n            if (confirmHeaderSignOut) void signOut();\n            else setConfirmHeaderSignOut(true);\n          }}\n          aria-label={t(\"profile.action.signOut\")}\n          className={cn(\n            \"inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-3 text-mist transition\",\n            confirmHeaderSignOut\n              ? \"border-rose-400 bg-rose-500/15 text-rose-200\"\n              : \"border-border bg-card/60 hover:border-rose-400/50 hover:text-rose-300\",\n          )}\n        >\n          <LogOut className=\"h-4 w-4\" />\n          {confirmHeaderSignOut && (\n            <span className=\"font-display text-[11px] font-semibold uppercase tracking-[0.12em]\">\n              {t(\"profile.action.signOut\")}\n            </span>\n          )}\n        </button>",
        ),
        (
            "      <div ref={signOutSectionRef} className=\"mx-5 mt-4 scroll-mt-24\">\n        <button\n          ref={signOutButtonRef}\n          onClick={signOut}\n          className={`flex w-full items-center justify-center gap-2 rounded-2xl border bg-card px-4 py-3.5 font-display text-sm font-semibold uppercase tracking-[0.2em] text-mist transition hover:text-pearl ${\n            highlightSignOut\n              ? \"border-gold ring-2 ring-gold text-pearl\"\n              : \"border-border\"\n          }`}\n        >\n          <LogOut className=\"h-4 w-4\" /> {t(\"profile.action.signOut\")}\n        </button>\n      </div>",
            "      <div ref={signOutSectionRef} className=\"mx-5 mt-4 scroll-mt-24\">\n        <button\n          ref={signOutButtonRef}\n          onClick={() => void signOut()}\n          className=\"flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-3.5 font-display text-sm font-semibold uppercase tracking-[0.2em] text-mist transition hover:text-pearl\"\n        >\n          <LogOut className=\"h-4 w-4\" /> {t(\"profile.action.signOut\")}\n        </button>\n      </div>",
        ),
    ],
)
print("all sign-out patches applied")

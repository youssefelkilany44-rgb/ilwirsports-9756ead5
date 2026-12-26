import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    if old not in s:
        raise SystemExit(f"anchor not found: {old[:80]!r}")
    s = s.replace(old, new, count)

rep('import { CompletionScene } from "@/components/ui/ilwir/CompletionScene";',
    'import { CompletionScene } from "@/components/ui/ilwir/CompletionScene";\nimport { EmailCodeSignIn } from "@/components/auth/EmailCodeSignIn";')

rep('  const [tab, setTab] = useState<Tab>(search.tab ?? "signin");',
    '  const [tab, setTab] = useState<Tab>(search.tab ?? "signin");\n  const [emailCodeMode, setEmailCodeMode] = useState(false);')

rep('            onClick={() => setTab(t)}',
    '            onClick={() => {\n              setTab(t);\n              setEmailCodeMode(false);\n            }}')

rep('onClick={() => setTab(tab === "signin" ? "signup" : "signin")}',
    'onClick={() => {\n              setEmailCodeMode(false);\n              setTab(tab === "signin" ? "signup" : "signin");\n            }}')

rep('''      <AnimatePresence mode="wait">
        <motion.div
          key={tab}''',
    '''      <AnimatePresence mode="wait">
        <motion.div
          key={emailCodeMode ? "email-code" : tab}''')

rep('''          {tab === "signin" ? (
            <form onSubmit={handleSignIn} className="space-y-3" noValidate>''',
    '''          {emailCodeMode ? (
            <EmailCodeSignIn
              email={email}
              onEmailChange={(v) => {
                setEmail(v);
                clearFieldError("email");
              }}
              onBack={() => setEmailCodeMode(false)}
            />
          ) : tab === "signin" ? (
            <form onSubmit={handleSignIn} className="space-y-3" noValidate>''')

rep('''              <AuthPrimaryButton busy={busy} label={busy ? "Signing in…" : "Sign in"} />
            </form>''',
    '''              <AuthPrimaryButton busy={busy} label={busy ? "Signing in…" : "Sign in"} />
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setOauthError(null);
                  setEmailCodeMode(true);
                }}
                className="min-h-[44px] w-full rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-100 transition-colors hover:bg-emerald-500/20"
              >
                Email me a sign-in code
              </button>
            </form>''')

rep('''              <AuthPrimaryButton
                busy={busy}
                label={busy ? "Creating account…" : "Create account"}
              />
            </form>''',
    '''              <AuthPrimaryButton
                busy={busy}
                label={busy ? "Creating account…" : "Create account"}
              />
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setOauthError(null);
                  setEmailCodeMode(true);
                }}
                className="min-h-[44px] w-full rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl transition-colors hover:border-gold/40 hover:bg-white/[0.10]"
              >
                Sign up with an email code
              </button>
            </form>''')

rep('''    const friendly = expired
      ? "That confirmation link has expired or was already used. Request a new one and try again."
      : cancelled
        ? "Sign-in was cancelled. You can try again anytime."
        : err === "no_session"
          ? "We couldn't establish a session. Please try again."
          : desc || `Sign-in failed (${err}). Please try again.`;''',
    '''    const friendly = expired
      ? "That link has expired or was already used. Request a new one and try again."
      : cancelled
        ? "Sign-in was cancelled. You can try again anytime."
        : err === "timeout"
          ? "Sign-in took too long. Check your connection and try again."
          : err === "no_session" ||
              err === "exchange_failed" ||
              err === "verify_failed" ||
              err === "session_failed"
            ? "We couldn't finish signing you in. Please try again."
            : err === "provider"
              ? desc || "The sign-in provider didn't complete. Please try again."
              : desc || `Sign-in failed (${err}). Please try again.`;''')

rep('''      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: callback.toString(),
      });''',
    '''      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: callback.toString(),
        extraParams: { prompt: "select_account" },
      });''')

rep('''    if (msg.includes("rate limit") || code === "over_request_rate_limit") {
      return { toast: "Too many attempts. Please wait a moment and try again." };
    }''',
    '''    if (msg.includes("rate limit") || code === "over_request_rate_limit") {
      return { toast: "Too many attempts. Please wait a moment and try again." };
    }
    if (msg.includes("provider is not enabled") || msg.includes("unsupported provider")) {
      return { toast: "That sign-in method isn't available right now. Use email instead." };
    }
    if (msg.includes("redirect_uri") || msg.includes("redirect uri")) {
      return { toast: "Sign-in is misconfigured right now. Please use email for the moment." };
    }
    if (msg.includes("access_denied") || msg.includes("cancelled") || msg.includes("canceled")) {
      return { toast: "Sign-in was cancelled." };
    }
    if (code.includes("flow_state") || msg.includes("code verifier") || msg.includes("invalid flow state")) {
      return { toast: "That sign-in link expired. Please try again." };
    }''')

open(p, 'w', encoding='utf-8').write(s)
print("patched", p, len(s))

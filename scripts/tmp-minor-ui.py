import sys


def patch(path, pairs):
    with open(path, encoding="utf-8") as f:
        s = f.read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print("FAIL", path, "matches=", n, "for", old[:70].replace("\n", "\\n"))
            sys.exit(1)
        s = s.replace(old, new)
    with open(path, "w", encoding="utf-8") as f:
        f.write(s)
    print("patched", path)


patch("src/components/cards/PremiumSessionCard.tsx", [(
'''          {cardFeeMode === "checking" && (
            <p data-testid="split-halves-fee-checking" aria-live="polite" className="mt-1 text-[10px] text-mist">
              {t("sessions.card.pkgChecking")}
            </p>
          )}
''',
'''          {cardFeeMode === "checking" && (
            <span data-testid="split-halves-fee-checking" aria-live="polite" className="sr-only">
              {t("sessions.card.pkgChecking")}
            </span>
          )}
''')])

patch("src/routes/_tabs.tsx", [
    ('  const onboardingCheckedFor = useRef<string | null>(null);',
     '  const onboardingCheckedFor = useRef<string | null>(null);\n  // Cleared on the next navigation once profiles.onboarded is true, so the\n  // "Finish your profile" invite never lingers after onboarding saves.\n  const onboardingIncompleteRef = useRef(false);'),
    ('      if (onboardingCheckedFor.current === userId) return;\n      onboardingCheckedFor.current = userId;',
     '      const alreadyChecked = onboardingCheckedFor.current === userId;\n      if (alreadyChecked && !onboardingIncompleteRef.current) return;\n      onboardingCheckedFor.current = userId;'),
    ('      if (data.onboarded === false) {\n        setOnboardingIncomplete(true);',
     '      if (data.onboarded === false) {\n        onboardingIncompleteRef.current = true;\n        setOnboardingIncomplete(true);'),
    ('        navigate({ to: "/onboarding", search: { redirect: target } });\n      }\n    };',
     '        navigate({ to: "/onboarding", search: { redirect: target } });\n      } else {\n        onboardingIncompleteRef.current = false;\n        setOnboardingIncomplete(false);\n      }\n    };'),
    ('  }, [navigate, authBoot.getState().user?.id]);',
     '  }, [navigate, authBoot.getState().user?.id, pathname]);'),
])

import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — ILWIR" },
      { name: "description", content: "How ILWIR Sports collects, uses, and protects your personal data." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-background px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <Link to="/login" className="text-[11px] uppercase tracking-[0.3em] text-mist hover:text-pearl">
          ← Back
        </Link>
        <h1 className="mt-4 font-display text-3xl font-bold text-pearl">Privacy Policy</h1>
        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-mist">Last updated: May 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-mist">
          <Section title="1. Information We Collect">
            Account info (name, email), profile details you choose to share, sessions and clubs you join, payment
            metadata (we never store full card numbers), device and usage analytics, and approximate location when
            you use map features.
          </Section>
          <Section title="2. How We Use Information">
            To operate the Service, match you with relevant sessions/clubs, process payments, prevent fraud and
            abuse, and improve product quality. We never sell your personal data.
          </Section>
          <Section title="3. Sharing">
            With other users (only what you make visible on your profile), with payment processors, with service
            providers under strict confidentiality, and where legally required.
          </Section>
          <Section title="4. Data Retention">
            We keep account data while your account is active. You can request deletion at any time from Settings
            or by emailing us.
          </Section>
          <Section title="5. Security">
            We use industry-standard encryption in transit and at rest. No system is 100% secure — please use a
            strong, unique password.
          </Section>
          <Section title="6. Your Rights">
            Depending on your jurisdiction you may have rights to access, correct, export, or delete your data.
            Contact us to exercise them.
          </Section>
          <Section title="7. Cookies & Tracking">
            We use essential cookies for authentication and limited analytics to understand usage. You can control
            non-essential tracking from your device settings.
          </Section>
          <Section title="8. Children">
            The Service is not directed to children under 13. We do not knowingly collect their data.
          </Section>
          <Section title="9. Changes">
            We will notify you of material changes via the app or email.
          </Section>
          <Section title="10. Contact">
            Privacy questions? Email <a href="mailto:privacy@ilwir.app" className="text-emerald-glow underline">privacy@ilwir.app</a>.
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-base font-semibold text-pearl">{title}</h2>
      <p className="mt-2">{children}</p>
    </section>
  );
}

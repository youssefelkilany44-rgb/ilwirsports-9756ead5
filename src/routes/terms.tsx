import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — ILWIR" },
      { name: "description", content: "ILWIR Sports Terms of Service governing your use of the platform." },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="min-h-dvh bg-background px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <Link to="/login" className="text-[11px] uppercase tracking-[0.3em] text-mist hover:text-pearl">
          ← Back
        </Link>
        <h1 className="mt-4 font-display text-3xl font-bold text-pearl">Terms of Service</h1>
        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-mist">Last updated: May 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-mist">
          <Section title="1. Acceptance of Terms">
            By creating an account or using ILWIR Sports ("the Service"), you agree to these Terms of Service.
            If you do not agree, do not use the Service.
          </Section>
          <Section title="2. Eligibility">
            You must be at least 13 years old. By using the Service, you represent that you meet this requirement
            and that the information you provide is accurate.
          </Section>
          <Section title="3. Account Responsibilities">
            You are responsible for safeguarding your account credentials and for all activity under your account.
            Notify us immediately of any unauthorized use.
          </Section>
          <Section title="4. Conduct">
            You agree to act with respect, integrity, and brotherhood — the values at the heart of ILWIR. Harassment,
            hate speech, cheating, or any unlawful behavior will result in account suspension.
          </Section>
          <Section title="5. Sessions, Payments & Refunds">
            Hosts set their own session fees. ILWIR facilitates payment processing. Refunds are governed by the
            host's stated policy and applicable consumer law.
          </Section>
          <Section title="6. Content">
            You retain ownership of content you post but grant ILWIR a worldwide, non-exclusive license to display
            it within the Service. You are responsible for the content you upload.
          </Section>
          <Section title="7. Termination">
            We may suspend or terminate accounts that violate these Terms. You may delete your account at any time
            from Settings.
          </Section>
          <Section title="8. Disclaimers & Liability">
            The Service is provided "as is". To the fullest extent permitted by law, ILWIR is not liable for indirect
            or consequential damages arising from your use of the Service.
          </Section>
          <Section title="9. Changes">
            We may update these Terms. Material changes will be communicated in-app or by email.
          </Section>
          <Section title="10. Contact">
            Questions? Reach us at <a href="mailto:support@ilwir.app" className="text-emerald-glow underline">support@ilwir.app</a>.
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

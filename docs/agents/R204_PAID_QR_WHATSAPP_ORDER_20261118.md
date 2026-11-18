# Spec036 R204 — Paid QR and WhatsApp share ordering
18 November 2026 MYT · Owner screenshot ~18:30 · P0

## Evidence and cause
Owner screenshot: RSX 9pm to 11pm (Team Green, Right Wing) shows RM5 DuitNow QR and Upload receipt / Pay at venue actions under an automatic "You're in" / Share to WhatsApp dialog, while status is Awaiting payment. The paidYoureInReady effect in src/routes/sessions.$sessionId.tsx auto-opened the success dialog for Pending host approval, flagged receipt and venue/pending; it did not check the payment-choice dialog. Paid lineup-only claims also opened success without checking approval.

Production READ-ONLY aggregate for public session abb1befa-56cc-45e1-8393-2f95e527784f: venue/pending=2, upload/approved=1, venue/approved=1. No individual payer identified or altered.

## Source correction
- Remove auto paid success/share modal. Free confirmed joining still receives immediate success; server-approved paid transition keeps ApprovalCelebration. Paid claim with existing approved/pending payment retains its payment state; no duplicate chooser, scroll to existing status. New unpaid paid join still opens the payment choice.
- Manual Share lineup button remains available under participants for pending players, but adjacent copy clearly says the payment is not yet approved. No automatic WhatsApp launch or changed share data.
- Pure QR visibility policy hides pay-now QR when venue method or receipt is already recorded pending or under review, and displays a do-not-pay-twice notice. QR remains for fresh unpaid bookings and an explicit Change payment method action. Backend payment authority, receipt OCR, QR asset, refund policy, participant roster and XP untouched.
- Paid join and QR-state regressions updated; old 028 test fixture repaired to mock the now imported third lineup function, not a product behavior change.

## Release and acceptance
Focused source tests, protected 8GB TypeScript/security guard, PR/merge, exact Lovable SHA import and dual-domain x-deployment-id must pass separately. R201/R202/R203 publish acceptance and real consenting Android/WhatsApp OAuth, paid/free join, QR/venue moderation remain open. No real customer payment, join, SMS, WhatsApp message or entitlement mutated.

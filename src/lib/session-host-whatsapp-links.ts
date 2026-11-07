/** Manual, editable WhatsApp draft — never sends a message automatically. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanLabel(value: string, max: number): string {
  return value.replace(/[\r\n\x00-\x1f*_~]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildHostWhatsAppLink(
  verifiedPhoneE164: string,
  playerName: string,
  sessionTitle: string,
  sessionId: string,
  publicJoinSlug?: string | null,
): string | null {
  if (!/^\+[1-9]\d{7,14}$/.test(verifiedPhoneE164) || !SESSION_ID.test(sessionId)) return null;
  const safeName = cleanLabel(playerName, 80) || "there";
  const safeTitle = cleanLabel(sessionTitle, 120) || "our session";
  // Stable, player-accessible link; does not disclose payment or membership data.
  const isValidPublicSlug = !!publicJoinSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(publicJoinSlug);
  const sessionUrl = isValidPublicSlug
    ? "https://ilwirsports.app/join/" + publicJoinSlug
    : "https://ilwirsports.app/sessions/" + sessionId.toLowerCase();
  const message = [
    "Assalamu alaikum " + safeName + " 👋",
    "",
    "I'm hosting *" + safeTitle + "* through *ILWIR SPORTS*. When convenient, could you confirm your attendance? If you have any questions about the game or payment, feel free to reply here.",
    "",
    "⚽ *Session details and lineup:*",
    sessionUrl,
    "",
    "💚 *ILWIR SPORTS — Play with Purpose*",
    "Our five pillars: Iman • Leadership • Workrate • Ikhlas • Respect.",
    "“Play with purpose. Lead with respect.”",
    "",
    "🤲 May Allah grant everyone a safe, fair and enjoyable match. Ameen.",
    "",
    "If you'd rather communicate in the app, our private session chat is always available.",
  ].join("\n");
  return "https://wa.me/" + verifiedPhoneE164.slice(1) + "?text=" + encodeURIComponent(message);
}

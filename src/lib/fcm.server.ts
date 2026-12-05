import { signPushTrackToken } from "./push-track-token.server";
import { sanitizePushUrl } from "./safe-push-url";
/**
 * Firebase Admin helpers (server only).
 * Mints an OAuth2 access token from the service-account JSON via a signed
 * JWT and exchanges it at Google's token endpoint. The Web SDK is not used
 * on the server because Workers don't run the Node admin SDK reliably — we
 * speak FCM HTTP v1 + IID directly with `fetch`.
 */

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri?: string;
};

type CachedToken = { token: string; expiresAt: number };
let cachedAccessToken: CachedToken | null = null;

/**
 * Validates FIREBASE_SERVICE_ACCOUNT_JSON before any token exchange.
 * Returns a structured result so callers can surface a clear,
 * production-friendly error instead of a generic OAuth failure.
 */
export type ServiceAccountValidation =
  | { ok: true; sa: ServiceAccount }
  | { ok: false; code: ServiceAccountErrorCode; message: string };

export type ServiceAccountErrorCode =
  | "missing_env"
  | "invalid_json"
  | "missing_client_email"
  | "missing_private_key"
  | "invalid_private_key_pem"
  | "missing_project_id";

export function validateServiceAccount(): ServiceAccountValidation {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    return {
      ok: false,
      code: "missing_env",
      message:
        "Push notifications are not configured: FIREBASE_SERVICE_ACCOUNT_JSON is not set on the server. " +
        "Add the Firebase service-account JSON as a server secret to enable FCM delivery.",
    };
  }
  let parsed: ServiceAccount;
  try {
    parsed = JSON.parse(raw) as ServiceAccount;
  } catch {
    return {
      ok: false,
      code: "invalid_json",
      message:
        "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON. Paste the entire service-account file contents (including the outer braces) without escaping or truncation.",
    };
  }
  if (!parsed.client_email) {
    return {
      ok: false,
      code: "missing_client_email",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'client_email' field.",
    };
  }
  if (!parsed.private_key) {
    return {
      ok: false,
      code: "missing_private_key",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'private_key' field.",
    };
  }
  if (!parsed.project_id) {
    return {
      ok: false,
      code: "missing_project_id",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'project_id' field.",
    };
  }
  // Normalize literal "\n" escape sequences that often appear when the JSON
  // is pasted into a secrets UI that double-escapes newlines.
  if (parsed.private_key.includes("\\n")) {
    parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  }
  if (
    !parsed.private_key.includes("-----BEGIN PRIVATE KEY-----") ||
    !parsed.private_key.includes("-----END PRIVATE KEY-----")
  ) {
    return {
      ok: false,
      code: "invalid_private_key_pem",
      message:
        "FIREBASE_SERVICE_ACCOUNT_JSON 'private_key' is not a valid PEM block. " +
        "It must start with '-----BEGIN PRIVATE KEY-----' and end with '-----END PRIVATE KEY-----'.",
    };
  }
  return { ok: true, sa: parsed };
}

function getServiceAccount(): ServiceAccount | null {
  const result = validateServiceAccount();
  return result.ok ? result.sa : null;
}

export function fcmConfigStatus() {
  const validation = validateServiceAccount();
  return {
    apiKey: !!process.env.FIREBASE_API_KEY,
    authDomain: !!process.env.FIREBASE_AUTH_DOMAIN,
    projectId: !!process.env.FIREBASE_PROJECT_ID,
    messagingSenderId: !!process.env.FIREBASE_MESSAGING_SENDER_ID,
    appId: !!process.env.FIREBASE_APP_ID,
    vapidKey: !!process.env.FIREBASE_VAPID_PUBLIC_KEY,
    serviceAccount: validation.ok,
    serviceAccountError: validation.ok ? null : validation.message,
    serviceAccountErrorCode: validation.ok ? null : validation.code,
  };
}

function base64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function mintAccessToken(): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60_000 > Date.now()) {
    return cachedAccessToken.token;
  }
  const sa = getServiceAccount();
  if (!sa) {
    const v = validateServiceAccount();
    if (!v.ok) console.error("[fcm.server] mintAccessToken:", v.code, v.message);
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        "https://www.googleapis.com/auth/firebase.messaging " +
        "https://www.googleapis.com/auth/cloud-platform",
      aud: sa.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  let signature: string;
  try {
    const { createSign } = await import("node:crypto");
    const signer = createSign("RSA-SHA256");
    signer.update(signingInput);
    signer.end();
    signature = base64url(signer.sign(sa.private_key));
  } catch (err) {
    console.error("[fcm.server] JWT signing failed", err);
    return null;
  }
  const jwt = `${signingInput}.${signature}`;

  const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
  });
  if (!res.ok) {
    console.error("[fcm.server] OAuth exchange failed", res.status, await res.text());
    return null;
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

export type FcmSendInput = {
  /** Either token OR topic must be set. */
  token?: string;
  topic?: string;
  title: string;
  body: string;
  url?: string | null;
  imageUrl?: string | null;
  iconUrl?: string | null;
  campaignId?: string | null;
  /** Per-user notification_history row id, surfaced back to /push-track. */
  notificationId?: string | null;
  category?: string | null;
  /** Time-to-live in seconds (defaults to 86400 = 24h). Ensures delivery when device wakes up. */
  ttlSeconds?: number;
  /** R164: Optional collapse tag so reminders replace rather than stack. */
  tag?: string | null;
  /** R164: Optional epoch-ms expiry timestamp checked by SW to drop late queued pushes. */
  expiresAtMs?: number | null;
  /**
   * Lane C urgent-attendance extension. ONLY set for server-flagged urgent
   * attendance checks (session_reminder RSVP asks). The SW shows YES /
   * RELEASE SPOT actions solely from these fields — never globally.
   * All values land in FCM `data` (strings only) for the SW to consume.
   */
  sessionId?: string | null;
  urgent?: boolean;
  rsvpAsk?: boolean;
  reconfirmAsk?: boolean;
  yesUrl?: string | null;
  releaseUrl?: string | null;
};

export type FcmSendResult = {
  ok: boolean;
  status: number;
  messageId?: string;
  error?: string;
  invalidToken?: boolean;
};

export function buildFcmPayload(input: FcmSendInput): { message: Record<string, unknown> } {
  const data: Record<string, string> = {};
  // Old campaign rows may predate the write-time check: never ship a URL that
  // points off ilwirsports.app. The service worker then falls back to "/".
  const safePushUrl = sanitizePushUrl(input.url);
  if (safePushUrl) data.url = safePushUrl;
  if (input.campaignId) data.campaignId = input.campaignId;
  if (input.notificationId) {
    data.notificationId = input.notificationId;
    const tt = signPushTrackToken(input.notificationId);
    if (tt) data.trackToken = tt;
  }
  if (input.iconUrl) data.icon = input.iconUrl;
  if (input.category) data.category = input.category;
  if (input.tag) data.tag = input.tag;
  if (typeof input.expiresAtMs === "number" && Number.isFinite(input.expiresAtMs)) {
    data.expiresAtMs = String(Math.floor(input.expiresAtMs));
  }
  // Urgent-attendance one-tap actions (Lane C). Present ONLY when the
  // caller flagged this push urgent — the SW gates actions on these keys.
  if (input.sessionId) data.sessionId = input.sessionId;
  if (input.urgent) data.urgent = "1";
  if (input.rsvpAsk) data.rsvpAsk = "1";
  if (input.reconfirmAsk) data.reconfirmAsk = "1";
  if (input.yesUrl) data.yesUrl = input.yesUrl;
  if (input.releaseUrl) data.releaseUrl = input.releaseUrl;

  const target: Record<string, string> = input.topic
    ? { topic: input.topic }
    : { token: input.token! };

  const ttl = input.ttlSeconds ?? 86400;

  const message: Record<string, unknown> = {
    ...target,
    notification: {
      title: input.title,
      body: input.body,
      ...(input.imageUrl ? { image: input.imageUrl } : {}),
    },
    data,
    webpush: {
      headers: {
        Urgency: "high",
        TTL: String(ttl),
      },
      fcm_options: input.url ? { link: input.url } : undefined,
      notification: {
        icon: input.iconUrl || "/icon-192.png",
        badge: "/badge-96.png",
      },
    },
    // Spec 017 FR-017-40: native apps (Capacitor) show these on the LOCK
    // SCREEN with the app closed. Android: high priority + the app's
    // high-importance channel "ilwir_default" + public visibility. iOS:
    // apns-push-type alert, priority 10, sound, and mutable-content so the
    // notification service extension can attach the image.
    android: {
      priority: "high",
      ttl: `${ttl}s`,
      notification: {
        click_action: input.url || undefined,
        channel_id: "ilwir_default",
        visibility: "PUBLIC",
        default_sound: true,
        notification_priority: "PRIORITY_HIGH",
      },
    },
    apns: {
      headers: {
        "apns-priority": "10",
        "apns-push-type": "alert",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + ttl),
      },
      payload: { aps: { sound: "default", "mutable-content": 1 } },
      ...(input.imageUrl ? { fcm_options: { image: input.imageUrl } } : {}),
    },
  };

  return { message };
}

export async function sendFcmMessage(input: FcmSendInput): Promise<FcmSendResult> {
  const validation = validateServiceAccount();
  if (!validation.ok) {
    console.error("[fcm.server]", validation.code, validation.message);
    return { ok: false, status: 0, error: validation.message };
  }
  const sa = validation.sa;
  const accessToken = await mintAccessToken();
  if (!accessToken) return { ok: false, status: 0, error: "oauth_failed" };

  const { message } = buildFcmPayload(input);

  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ message }),
  });

  if (res.ok) {
    const data = (await res.json()) as { name?: string };
    return { ok: true, status: res.status, messageId: data.name };
  }

  const text = await res.text();
  const invalid =
    res.status === 404 ||
    res.status === 410 ||
    /UNREGISTERED|INVALID_ARGUMENT|registration-token-not-registered/i.test(text);
  return { ok: false, status: res.status, error: text.slice(0, 400), invalidToken: invalid };
}

/**
 * Subscribe / unsubscribe a device token to/from a topic via Firebase
 * Instance ID (IID) batch endpoints. Topic names must match `[a-zA-Z0-9-_.~%]+`.
 */
async function iidBatch(
  op: "batchAdd" | "batchRemove",
  topic: string,
  tokens: string[],
): Promise<{ ok: boolean; status: number; error?: string }> {
  const validation = validateServiceAccount();
  if (!validation.ok) {
    console.error("[fcm.server] iidBatch:", validation.code, validation.message);
    return { ok: false, status: 0, error: validation.message };
  }
  const accessToken = await mintAccessToken();
  if (!accessToken) return { ok: false, status: 0, error: "oauth_failed" };
  if (!/^[a-zA-Z0-9\-_.~%]+$/.test(topic)) {
    return { ok: false, status: 400, error: "invalid_topic" };
  }
  const res = await fetch(`https://iid.googleapis.com/iid/v1:${op}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      access_token_auth: "true",
    },
    body: JSON.stringify({ to: `/topics/${topic}`, registration_tokens: tokens }),
  });
  if (res.ok) return { ok: true, status: res.status };
  return { ok: false, status: res.status, error: (await res.text()).slice(0, 400) };
}

export function subscribeTokensToTopic(topic: string, tokens: string[]) {
  return iidBatch("batchAdd", topic, tokens);
}
export function unsubscribeTokensFromTopic(topic: string, tokens: string[]) {
  return iidBatch("batchRemove", topic, tokens);
}

import { signPushTrackToken } from "./push-track-token.server";
import { classifyFcmResponse, type FcmOutcome } from "./fcm-provider-receipt";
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

type CachedToken = { token: string; expiresAt: number; identity: string };
let cachedAccessToken: CachedToken | null = null;
const pendingAccessTokens = new Map<string, Promise<string | null>>();
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";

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
  | "missing_project_id"
  | "invalid_token_uri";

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
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof parsed.client_email !== "string" ||
    !parsed.client_email
  ) {
    return {
      ok: false,
      code: "missing_client_email",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'client_email' field.",
    };
  }
  if (typeof parsed.private_key !== "string" || !parsed.private_key) {
    return {
      ok: false,
      code: "missing_private_key",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'private_key' field.",
    };
  }
  if (typeof parsed.project_id !== "string" || !parsed.project_id) {
    return {
      ok: false,
      code: "missing_project_id",
      message: "FIREBASE_SERVICE_ACCOUNT_JSON is missing the required 'project_id' field.",
    };
  }
  if (
    parsed.token_uri !== undefined &&
    parsed.token_uri !== GOOGLE_TOKEN_URI &&
    parsed.token_uri !== "https://accounts.google.com/o/oauth2/token"
  ) {
    return {
      ok: false,
      code: "invalid_token_uri",
      message: "Firebase OAuth token endpoint must be an approved Google HTTPS endpoint.",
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
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(parsed.project_id))
    return {
      ok: false,
      code: "missing_project_id",
      message: "Firebase project ID must use the Google Cloud project ID format.",
    };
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

async function mintAccessToken(
  sa: ServiceAccount | null = getServiceAccount(),
): Promise<string | null> {
  if (!sa) return null;
  const { createHash } = await import("node:crypto");
  const identity = createHash("sha256")
    .update(
      JSON.stringify([
        sa.client_email,
        sa.project_id,
        sa.private_key,
        sa.token_uri ?? GOOGLE_TOKEN_URI,
      ]),
    )
    .digest("hex");
  if (cachedAccessToken?.identity === identity && cachedAccessToken.expiresAt - 60000 > Date.now())
    return cachedAccessToken.token;
  const existing = pendingAccessTokens.get(identity);
  if (existing) return existing;
  const promise = exchangeAccessToken(sa, identity);
  pendingAccessTokens.set(identity, promise);
  try {
    return await promise;
  } finally {
    if (pendingAccessTokens.get(identity) === promise) pendingAccessTokens.delete(identity);
  }
}
async function exchangeAccessToken(sa: ServiceAccount, identity: string): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        "https://www.googleapis.com/auth/firebase.messaging " +
        "https://www.googleapis.com/auth/cloud-platform",
      aud: sa.token_uri || GOOGLE_TOKEN_URI,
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
    console.error("[fcm.server] JWT signing failed");
    return null;
  }
  const jwt = `${signingInput}.${signature}`;

  const res = await fetch(sa.token_uri || GOOGLE_TOKEN_URI, {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
  });
  if (!res.ok) {
    console.error("[fcm.server] OAuth exchange failed", res.status);
    return null;
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  if (
    !data ||
    typeof data.access_token !== "string" ||
    !data.access_token.trim() ||
    /[\r\n]/.test(data.access_token) ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0 ||
    data.expires_in > 86400
  )
    return null;
  cachedAccessToken = {
    identity,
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
  /** V2 token minted only after a durable, bound delivery claim. */
  trackingCapability?: string;
  platform?: string;
  category?: string | null;
  /** Time-to-live in seconds (defaults to 86400 = 24h). Ensures delivery when device wakes up. */
  ttlSeconds?: number;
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
  outcome?: FcmOutcome;
};

export function buildFcmPayload(input: FcmSendInput): { message: Record<string, unknown> } {
  const data: Record<string, string> = {};
  if (input.url) data.url = input.url;
  if (input.campaignId) data.campaignId = input.campaignId;
  if (input.notificationId) {
    data.notificationId = input.notificationId;
    const tt = input.trackingCapability ?? signPushTrackToken(input.notificationId);
    if (tt) data.trackToken = tt;
  }
  if (input.iconUrl) data.icon = input.iconUrl;
  if (input.category) data.category = input.category;
  // Urgent-attendance one-tap actions (Lane C). Present ONLY when the
  // caller flagged this push urgent — the SW gates actions on these keys.
  if (input.sessionId) data.sessionId = input.sessionId;
  if (input.urgent) data.urgent = "1";
  if (input.rsvpAsk) data.rsvpAsk = "1";
  if (input.reconfirmAsk) data.reconfirmAsk = "1";
  if (input.yesUrl) data.yesUrl = input.yesUrl;
  if (input.releaseUrl) data.releaseUrl = input.releaseUrl;

  // Data-only web pushes are displayed once by our service worker. Native
  // alert payloads remain available to the OS when JavaScript is not running.
  const manualWebDisplay = ["web", "desktop", "android-pwa", "ios-pwa"].includes(
    input.platform ?? "",
  );
  if (manualWebDisplay) {
    data.title = input.title;
    data.body = input.body;
    if (input.imageUrl) data.image = input.imageUrl;
  }

  const target: Record<string, string> = input.topic
    ? { topic: input.topic }
    : { token: input.token! };

  const ttl = input.ttlSeconds ?? 86400;

  const message: Record<string, unknown> = {
    ...target,
    ...(!manualWebDisplay
      ? {
          notification: {
            title: input.title,
            body: input.body,
            ...(input.imageUrl ? { image: input.imageUrl } : {}),
          },
        }
      : {}),
    data,
    webpush: {
      headers: {
        Urgency: "high",
        TTL: String(ttl),
      },
      fcm_options: !manualWebDisplay && input.url ? { link: input.url } : undefined,
      ...(!manualWebDisplay
        ? {
            notification: {
              icon: input.iconUrl || "/icon-192.png",
              badge: "/icon-192.png",
            },
          }
        : {}),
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
    return { ok: false, status: 0, error: validation.message, outcome: "not_attempted" };
  }
  const tokenValid =
    typeof input.token === "string" && input.token.length <= 4096 && /^\S+$/.test(input.token);
  const topicValid =
    typeof input.topic === "string" &&
    input.topic.length <= 900 &&
    /^[a-zA-Z0-9_.~%-]+$/.test(input.topic);
  if (!((tokenValid && input.topic == null) || (topicValid && input.token == null)))
    return { ok: false, status: 0, error: "invalid_fcm_target", outcome: "not_attempted" };
  // Provider topic subscriptions can outlive account ownership. All topic
  // campaigns must expand their owned registration snapshot before transport.
  if (input.topic)
    return {
      ok: false,
      status: 0,
      error: "topic_requires_owned_snapshot",
      outcome: "not_attempted",
    };
  const sa = validation.sa;
  let accessToken: string | null;
  try {
    accessToken = await mintAccessToken(sa);
  } catch {
    return { ok: false, status: 0, error: "oauth_failed", outcome: "not_attempted" };
  }
  if (!accessToken)
    return { ok: false, status: 0, error: "oauth_failed", outcome: "not_attempted" };
  const { message } = buildFcmPayload(input);
  let res: Response;
  try {
    res = await fetch(
      "https://fcm.googleapis.com/v1/projects/" +
        encodeURIComponent(sa.project_id) +
        "/messages:send",
      {
        signal: AbortSignal.timeout(15000),
        redirect: "error",
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "content-type": "application/json" },
        body: JSON.stringify({ message }),
      },
    );
  } catch {
    return { ok: false, status: 0, error: "provider_outcome_unknown", outcome: "unknown" };
  }
  if (res.status === 401 && cachedAccessToken?.token === accessToken) cachedAccessToken = null;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* A 2xx without a usable receipt is unknown. */
  }
  return classifyFcmResponse(res.status, data, sa.project_id, input.token ? "token" : "topic");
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

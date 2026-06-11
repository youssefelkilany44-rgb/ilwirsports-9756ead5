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

function getServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as ServiceAccount;
    if (!sa.client_email || !sa.private_key) return null;
    if (sa.private_key.includes("\\n")) {
      sa.private_key = sa.private_key.replace(/\\n/g, "\n");
    }
    return sa;
  } catch {
    return null;
  }
}

export function fcmConfigStatus() {
  return {
    apiKey: !!process.env.FIREBASE_API_KEY,
    authDomain: !!process.env.FIREBASE_AUTH_DOMAIN,
    projectId: !!process.env.FIREBASE_PROJECT_ID,
    messagingSenderId: !!process.env.FIREBASE_MESSAGING_SENDER_ID,
    appId: !!process.env.FIREBASE_APP_ID,
    vapidKey: !!process.env.FIREBASE_VAPID_PUBLIC_KEY,
    serviceAccount: !!getServiceAccount(),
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
  if (!sa) return null;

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
};

export type FcmSendResult = {
  ok: boolean;
  status: number;
  messageId?: string;
  error?: string;
  invalidToken?: boolean;
};

export async function sendFcmMessage(input: FcmSendInput): Promise<FcmSendResult> {
  const sa = getServiceAccount();
  if (!sa) return { ok: false, status: 0, error: "service_account_missing" };
  const accessToken = await mintAccessToken();
  if (!accessToken) return { ok: false, status: 0, error: "oauth_failed" };

  const data: Record<string, string> = {};
  if (input.url) data.url = input.url;
  if (input.campaignId) data.campaignId = input.campaignId;
  if (input.notificationId) data.notificationId = input.notificationId;
  if (input.iconUrl) data.icon = input.iconUrl;
  if (input.category) data.category = input.category;

  const target: Record<string, string> = input.topic
    ? { topic: input.topic }
    : { token: input.token! };

  const message: Record<string, unknown> = {
    ...target,
    notification: {
      title: input.title,
      body: input.body,
      ...(input.imageUrl ? { image: input.imageUrl } : {}),
    },
    data,
    webpush: {
      headers: { Urgency: "high" },
      fcm_options: input.url ? { link: input.url } : undefined,
      notification: {
        icon: input.iconUrl || "/icon-192.png",
        badge: "/icon-192.png",
      },
    },
    android: {
      priority: "high",
      notification: { click_action: input.url || undefined },
    },
    apns: {
      headers: { "apns-priority": "10" },
      payload: { aps: { sound: "default" } },
    },
  };

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ message }),
    },
  );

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
  const sa = getServiceAccount();
  if (!sa) return { ok: false, status: 0, error: "service_account_missing" };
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
      "access_token_auth": "true",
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

import type { AuthMethod, AuthSetting } from "./staff-health-summary";

/** Read only the auth backend's published configuration flags. Never log URLs, keys or response bodies. */
export async function readAuthMethodSettings(): Promise<Record<AuthMethod, AuthSetting>> {
  const unknown = { email: null, google: null, apple: null };
  try {
    const origin = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!origin || !key) return unknown;
    const url = new URL("/auth/v1/settings", origin);
    if (url.protocol !== "https:" || url.username || url.password) return unknown;
    const result = await fetch(url, {
      headers: { apikey: key },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!result.ok) return unknown;
    const data = (await result.json()) as { external?: Record<string, unknown> };
    const flag = (name: AuthMethod): AuthSetting =>
      typeof data.external?.[name] === "boolean" ? (data.external[name] as boolean) : null;
    return { email: flag("email"), google: flag("google"), apple: flag("apple") };
  } catch {
    return unknown;
  }
}

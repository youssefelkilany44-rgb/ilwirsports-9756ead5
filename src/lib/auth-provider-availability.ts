/**
 * Which sign-in providers the app is allowed to offer.
 *
 * Apple sign-in is not enabled in the auth provider configuration: pressing
 * Continue with Apple sends the browser to the authorize endpoint, which
 * answers with a raw JSON error ("Unsupported provider: provider is not
 * enabled"). That is a dead end a visitor can see, so the button is gated
 * rather than deleted: Apple sign-in is still wanted, and flipping the one
 * constant below brings it back on every screen that reads it.
 *
 * The live truth is available from readAuthMethodSettings()
 * (src/lib/staff-auth-health.server.ts), which reads /auth/v1/settings. These
 * screens gate on the constant instead because /login is the one page that must
 * never wait on a second request before it paints; a screen that can afford the
 * call should prefer the live value.
 */
export const APPLE_SIGN_IN_ENABLED = false;

# Building for App Store & Play Store

The web app is wrapped with Capacitor and a native bridge (`src/lib/native-bridge.ts`) wires the native splash, status bar, keyboard, deep links, Android back button, app-resume refresh, and network status into the same TanStack router / Supabase / React Query that powers the web. All web behaviour — routing, auth, realtime, deep links, share, notifications — is preserved 1:1; the bridge only adds native polish on iOS/Android and is a no-op in the browser / Lovable preview.

## Native plugins in use

`@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`, `@capacitor/keyboard`, `@capacitor/haptics`, `@capacitor/network`. Add more (push, share, camera) without touching routing — extend `installNativeBridge`.

## One-time setup (on your machine)

After pulling the repo via GitHub:

```bash
npm install
npm run build
npx cap add ios
npx cap add android
npx cap sync
```

## Every time you change web code

```bash
npm run build
npx cap sync
```

## Open native projects

```bash
npx cap open ios       # requires macOS + Xcode
npx cap open android   # requires Android Studio
```

## App identifiers

- **Bundle ID / Package**: `com.ilwirsports.app`
- **App name**: `ILWIR SPORTS`
- **Theme / splash color**: `#0A0A0A`

## Icons & splash

Source icon: `public/icon-1024.png`. To regenerate native icon/splash sets after editing it:

```bash
npm i -D @capacitor/assets
npx capacitor-assets generate --iconBackgroundColor "#0A0A0A" --splashBackgroundColor "#0A0A0A"
```

## Submission checklist

### Both stores
- [ ] Privacy policy URL (publicly hosted)
- [ ] Terms of service URL
- [ ] Support email / contact URL
- [ ] App description, keywords, screenshots (6.7" iPhone + 6.5" iPhone for iOS; phone + 7"/10" tablet for Android)
- [ ] Age rating questionnaire
- [ ] Data-collection / privacy disclosures (what you collect via Lovable Cloud auth, analytics, etc.)

### Apple App Store
- [ ] Apple Developer Program membership ($99/yr)
- [ ] App Store Connect app record with bundle ID `com.ilwirsports.app`
- [ ] Signing certificate + provisioning profile (Xcode → Signing & Capabilities)
- [ ] Archive in Xcode → Distribute App → App Store Connect
- [ ] If you use Sign in with Apple, enable the capability in Xcode
- [ ] Test on a real device via TestFlight before submitting

### Google Play Store
- [ ] Play Console account ($25 one-time)
- [ ] Create app, set package `com.ilwirsports.app`
- [ ] Generate upload keystore (Android Studio → Build → Generate Signed Bundle)
- [ ] Build → AAB (Android App Bundle) → upload to Internal Testing first
- [ ] Complete Data Safety form
- [ ] Target SDK must be current Play requirement (Android Studio handles this)

## OAuth redirect (Google sign-in inside the native shell)

Add the custom scheme `com.ilwirsports.app://` to your Supabase Auth → URL Configuration → Redirect URLs, and configure Google OAuth client IDs for iOS and Android in Google Cloud Console.

## Push notifications (optional, later)

```bash
npm i @capacitor/push-notifications
npx cap sync
```
Then configure APNs (iOS) and Firebase (Android).

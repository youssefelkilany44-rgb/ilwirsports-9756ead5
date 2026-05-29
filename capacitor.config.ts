import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.ilwirsports.app",
  appName: "ILWIR SPORTS",
  webDir: "dist/client",
  backgroundColor: "#0A0A0A",
  ios: {
    contentInset: "always",
    backgroundColor: "#0A0A0A",
  },
  android: {
    backgroundColor: "#0A0A0A",
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: false,
      backgroundColor: "#0A0A0A",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
      fadeOutDuration: 250,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0A0A0A",
      overlaysWebView: false,
    },
    Keyboard: {
      resize: "native",
      resizeOnFullScreen: true,
      style: "DARK",
    },
    App: {
      // Universal Links + App Links + custom scheme. Keep this in sync
      // with the AASA + assetlinks endpoints under /.well-known/.
      launchUrl: "https://ilwirsports.app",
    },
  },
};

export default config;

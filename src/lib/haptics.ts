/**
 * Cross-platform Haptic Engine (R148):
 * 1. Native Capacitor (iOS Taptic Engine & Android) via @capacitor/haptics
 * 2. Android Chrome / PWA via navigator.vibrate() with tuned motor durations
 * 3. iPhone / iOS 18+ Safari & PWA via synchronous <input type="checkbox" switch>
 *    label click inside trusted user gestures
 */

export type HapticCapability = "native" | "vibrate" | "ios-switch" | "visual";

let enabled = true;
let lastFiredAt = 0;
let cooldownMs = 60;

export function setHapticEnabled(value: boolean) {
  enabled = value;
}

export function isHapticEnabled() {
  return enabled;
}

export function setHapticCooldown(ms: number) {
  cooldownMs = Math.max(0, ms);
}

function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

function isIosSafariLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iP(hone|ad|od)/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function getHapticCapability(): HapticCapability {
  if (isCapacitorNative()) return "native";
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") return "vibrate";
  if (isIosSafariLike()) return "ios-switch";
  return "visual";
}

/**
 * Synchronous iOS 18+ Safari/PWA Taptic click via hidden <input type="checkbox" switch>.
 * Must be called synchronously within a trusted pointer/click gesture.
 */
function triggerIosSwitchTaptic(): boolean {
  if (typeof document === "undefined") return false;
  try {
    let label = document.getElementById("ilwir-ios-haptic-label") as HTMLLabelElement | null;
    if (!label) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.id = "ilwir-ios-haptic-switch";
      input.setAttribute("switch", "");
      input.setAttribute("aria-hidden", "true");
      input.tabIndex = -1;
      input.style.cssText =
        "position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;width:1px;height:1px;";

      label = document.createElement("label");
      label.id = "ilwir-ios-haptic-label";
      label.htmlFor = input.id;
      label.setAttribute("aria-hidden", "true");
      label.style.cssText = input.style.cssText;

      document.body.appendChild(input);
      document.body.appendChild(label);
    }
    label.click();
    return true;
  } catch {
    return false;
  }
}

function fireCapacitorHaptic(kind: "light" | "medium" | "heavy" | "success" | "selection") {
  void import("@capacitor/haptics")
    .then(({ Haptics, ImpactStyle, NotificationType }) => {
      if (kind === "selection") return Haptics.selectionChanged();
      if (kind === "success") return Haptics.notification({ type: NotificationType.Success });
      const style =
        kind === "heavy"
          ? ImpactStyle.Heavy
          : kind === "medium"
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
      return Haptics.impact({ style });
    })
    .catch(() => {});
}

export function haptic(
  pattern: number | number[] = 15,
  opts?: { force?: boolean; kind?: "light" | "medium" | "heavy" | "success" | "selection" },
) {
  // DEEN-10: Disabled haptics MUST NEVER be bypassed by force or milestone helpers.
  if (!enabled) return;
  if (typeof navigator === "undefined") return;
  const now = Date.now();
  if (!opts?.force && now - lastFiredAt < cooldownMs) return;
  lastFiredAt = now;

  if (isCapacitorNative()) {
    fireCapacitorHaptic(opts?.kind ?? (Array.isArray(pattern) ? "medium" : "light"));
    return;
  }

  let vibrated = false;
  try {
    const nav = navigator as unknown as {
      vibrate?: (p: number | number[]) => boolean;
      userActivation?: { hasBeenActive?: boolean };
    };
    // Avoid Chrome's "Blocked call to navigator.vibrate because user hasn't tapped" intervention
    const canVibrate = nav.userActivation ? Boolean(nav.userActivation.hasBeenActive) : true;
    if (canVibrate && typeof nav.vibrate === "function") {
      vibrated = Boolean(nav.vibrate(pattern));
    }
  } catch {
    /* noop */
  }

  if (!vibrated && isIosSafariLike()) {
    triggerIosSwitchTaptic();
  }
}

export function hapticSelection() {
  haptic(15, { kind: "selection" });
}

export function hapticSuccess() {
  haptic([18, 45, 30], { force: true, kind: "success" });
}

/** Signature tactile pulse fired synchronously on Barakah mode tap. */
export function hapticBarakah() {
  haptic([20, 50, 15], { force: true, kind: "medium" });
}

/** Milestone haptic — bypasses cooldown for streak/achievement/reward moments. */
export function milestoneHaptic(pattern: number | number[] = [15, 35, 22, 40, 45]) {
  haptic(pattern, { force: true, kind: "heavy" });
}

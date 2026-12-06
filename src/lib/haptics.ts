/** A tiny tap on phones that support vibration (most Android browsers). Silent elsewhere. */
export function haptic(ms = 8): void {
  try {
    if (typeof navigator === "undefined" || !navigator.vibrate) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.reducedMotion === "true") return;
    navigator.vibrate(ms);
  } catch {
    // Vibration can be blocked; the tap simply has no feedback.
  }
}

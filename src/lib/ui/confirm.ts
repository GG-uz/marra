/**
 * "Pulse to confirm": after a save succeeds, the button that started it
 * pulses once and shows a check mark (see `ConfirmPulse` and `.is-confirmed`
 * in globals.css). Forms only need to call `announceSaved()` on success.
 */
export const SAVED_EVENT = "marra:saved";

export function announceSaved() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SAVED_EVENT));
  }
}

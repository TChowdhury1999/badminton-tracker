// "Add to Home Screen" helper.
// Android/Chrome fires `beforeinstallprompt` when the app is installable; we catch it and call it from our own button.
// iPhone/Safari has no such API, so we show the manual steps instead.
let deferred = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; window.dispatchEvent(new Event("bt:installable")); });
window.addEventListener("appinstalled", () => { deferred = null; window.dispatchEvent(new Event("bt:installable")); });

export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const canPrompt = () => deferred !== null;

export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  window.dispatchEvent(new Event("bt:installable")); // prompts are single-use: redraw the card
  return outcome === "accepted";
}

/**
 * In-memory foreground signal for Explore.
 *
 * The Android WorkManager discovery run can execute while the app is open.
 * When Explore is focused (and the app is foregrounded), background work
 * should yield rather than compete for the catalogue queue, WebView queue or
 * search cache. This module is intentionally tiny so both the UI and the
 * background modules can share the signal without importing React.
 */
let exploreForegroundActive = false;

export function setDiscoveryForegroundActive(active: boolean): void {
  exploreForegroundActive = active;
}

export function isDiscoveryForegroundActive(): boolean {
  return exploreForegroundActive;
}

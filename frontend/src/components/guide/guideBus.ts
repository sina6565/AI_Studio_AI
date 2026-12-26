/**
 * Open the SINA guide from anywhere (the home's "AI Chat" card). The guide may not be mounted yet
 * (it loads when the page is idle), so the request is remembered until it is.
 */
export const OPEN_GUIDE_EVENT = 'sina:open-guide';
let pending = false;

export function openGuide(): void {
  pending = true;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_GUIDE_EVENT));
}

/** True once per request: the guide calls this when it mounts. */
export function consumeOpenRequest(): boolean {
  const p = pending;
  pending = false;
  return p;
}

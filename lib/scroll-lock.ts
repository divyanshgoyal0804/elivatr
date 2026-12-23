/** Shared handle on the smooth-scroll instance, so overlays (the menu) can freeze the page without importing Lenis. */
interface Stoppable { stop(): void; start(): void }

let instance: Stoppable | null = null;
let locks = 0;

export function registerScroller(l: Stoppable | null) {
  instance = l;
  if (l && locks > 0) l.stop();
}

/** Freeze page scrolling (menu open). Counted, so nested callers cannot unlock each other. Returns the release function. */
export function lockScroll(): () => void {
  locks += 1;
  instance?.stop();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) instance?.start();
  };
}

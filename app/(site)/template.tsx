"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** The first mount is the page the visitor landed on (no entrance, so LCP is never delayed). */
let landed = false;

/**
 * Route transition: a template re-mounts on every navigation, so the incoming page fades in (opacity only, 0.35 s,
 * so scroll measurements never see a moving layout). Interruptible by nature (a new navigation replaces the node),
 * and CSS-gated to `html.js` + no-preference, so no JS or reduced motion means no transition at all.
 * The flag is set on the DOM after hydration, never during render, so server and client markup always agree.
 */
export default function Template({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (landed) ref.current?.setAttribute("data-route-enter", "");
    landed = true;
  }, []);
  return <div ref={ref}>{children}</div>;
}

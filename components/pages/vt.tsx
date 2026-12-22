"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ComponentProps, type MouseEvent } from "react";

/**
 * Shared-element transition thumbnail → detail hero via the View Transitions API.
 * React's <ViewTransition>/Next's experimental.viewTransition is not stable in Next 15.5, so a small
 * helper tags the clicked image with `view-transition-name: work-hero` (the detail hero carries the same
 * name permanently) and wraps the client navigation in document.startViewTransition().
 * No-ops (plain navigation) where unsupported, under reduced motion, or for modified clicks.
 */
let pending: (() => void) | null = null;

export function TransitionLink({ children, href, onClick, ...rest }: ComponentProps<typeof Link>) {
  const router = useRouter();
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
    if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const crop = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-vt-source]");
    if (!crop) return;
    e.preventDefault();
    crop.style.viewTransitionName = "work-hero";
    doc.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          const done = () => {
            pending = null;
            resolve();
          };
          pending = done;
          window.setTimeout(done, 1500); // never hang the page
          router.push(String(href));
        }),
    );
  };
  return (
    <Link href={href} onClick={handle} {...rest}>
      {children}
    </Link>
  );
}

/** Rendered once by the detail page: releases the pending transition when the new hero is in the DOM. */
export function VtReady() {
  useEffect(() => {
    const id = requestAnimationFrame(() => pending?.());
    return () => cancelAnimationFrame(id);
  }, []);
  return null;
}

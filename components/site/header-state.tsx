"use client";

import { useEffect } from "react";

/** Flags the enclosing header while the page is at its top, so CSS can keep it transparent over the lime hero and solid after. */
export function HeaderState() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!header) return;
    const set = () => { header.dataset.top = window.scrollY < 24 ? "true" : "false"; };
    set();
    window.addEventListener("scroll", set, { passive: true });
    return () => window.removeEventListener("scroll", set);
  }, []);
  return null;
}

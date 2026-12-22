"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { activeTabFor, normalizePath, type TabKey } from "@/lib/routes";

interface Item { key: TabKey; label: string; href: string; hasDropdown: boolean }
interface Service { label: string; href: string }

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function HeaderNav({ items, services }: { items: Item[]; services: Service[] }) {
  const pathname = usePathname();
  const active = activeTabFor(pathname);
  const listRef = useRef<HTMLUListElement>(null);
  const linkRefs = useRef<Partial<Record<TabKey, HTMLAnchorElement | null>>>({});
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const placedOnce = useRef(false);

  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const servicesWrapRef = useRef<HTMLLIElement>(null);
  const panelId = useId();

  /** Position the red indicator under the active link. First placement is instant (direct URL load). */
  const place = useCallback(() => {
    const ind = indicatorRef.current;
    const list = listRef.current;
    if (!ind || !list) return;
    const link = active ? linkRefs.current[active] : null;
    if (!link || list.offsetParent === null) {
      ind.dataset.ready = "false";
      return;
    }
    const lr = list.getBoundingClientRect();
    const r = link.getBoundingClientRect();
    ind.style.setProperty("--ind-x", `${r.left - lr.left}px`);
    ind.style.setProperty("--ind-w", `${r.width / 100}`);
    ind.dataset.ready = "true";
  }, [active]);

  useIsoLayoutEffect(() => {
    place();
    if (!placedOnce.current) {
      placedOnce.current = true;
      // Enable the slide only after the first (instant) placement has painted.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (indicatorRef.current) indicatorRef.current.dataset.animate = "true";
      }));
    }
  }, [place]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const ro = new ResizeObserver(() => place());
    ro.observe(list);
    window.addEventListener("resize", place);
    void document.fonts?.ready.then(place);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [place]);

  // Close dropdown on route change
  useEffect(() => { setOpen(false); }, [pathname]);

  // Outside click, Escape (focus returns to toggle), focus leaving the group
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!servicesWrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = normalizePath(pathname);

  return (
    <nav aria-label="Main" className="relative hidden h-full lg:block">
      <ul className="nav-list" ref={listRef}>
        {items.map((item) => (
          <li
            key={item.key}
            className="nav-item"
            ref={item.hasDropdown ? servicesWrapRef : undefined}
            onBlur={
              item.hasDropdown
                ? (e) => {
                    // Safari does not focus links/buttons on click, so relatedTarget is null for in-menu clicks: only a real
                    // focus move outside closes here; pointer presses outside are handled by the pointerdown listener.
                    const next = e.relatedTarget as Node | null;
                    if (open && next && !e.currentTarget.contains(next)) setOpen(false);
                  }
                : undefined
            }
          >
            <Link
              ref={(el) => { linkRefs.current[item.key] = el; }}
              href={item.href}
              className="nav-link"
              aria-current={current === item.href ? "page" : active === item.key ? "true" : undefined}
            >
              {item.label}
            </Link>
            {item.hasDropdown && (
              <>
                <button
                  ref={toggleRef}
                  type="button"
                  className="nav-toggle"
                  aria-expanded={open}
                  aria-controls={panelId}
                  aria-label={`${item.label} menu`}
                  onClick={() => setOpen((v) => !v)}
                >
                  <svg width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden="true">
                    <path d="M1 1.5 6 6.5l5-5" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </button>
                <ul id={panelId} className="dropdown" data-open={open}>
                  {services.map((s) => (
                    <li key={s.href}>
                      <Link href={s.href} aria-current={current === s.href ? "page" : undefined}>
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ))}
      </ul>
      <span ref={indicatorRef} className="nav-indicator" aria-hidden="true" data-ready="false" />
    </nav>
  );
}

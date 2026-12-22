"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { normalizePath } from "@/lib/routes";

interface Props {
  items: { key: string; label: string; href: string; isGroup: boolean }[];
  services: { label: string; href: string }[];
  cta: { label: string; href: string };
  tagline: string | null;
  phone: { text: string; href: string } | null;
  email: { text: string; href: string } | null;
  logo: { src: string; width: number; height: number };
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function MobileMenu({ items, services, cta, tagline, phone, email, logo }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const subId = useId();

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    if (returnFocus) openerRef.current?.focus();
  }, []);

  // Route change closes the menu (focus stays where navigation put it).
  useEffect(() => { setOpen(false); setServicesOpen(false); }, [pathname]);

  // Open: lock scroll, move focus in. Close above 1024px.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    // Background (main, footer, the rest of the header) is inert while the modal dialog is open.
    const dialog = dialogRef.current;
    const header = dialog?.closest("header");
    const behind = [
      ...document.querySelectorAll<HTMLElement>("main, footer, body > a[href^='#']"),
      ...Array.from(header?.children ?? []).filter((c): c is HTMLElement => c instanceof HTMLElement && !c.contains(dialog)),
    ].filter((el) => !el.inert);
    behind.forEach((el) => { el.inert = true; });
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => { if (mq.matches) setOpen(false); };
    mq.addEventListener("change", onMq);
    return () => {
      document.body.style.overflow = prev;
      behind.forEach((el) => { el.inert = false; });
      mq.removeEventListener("change", onMq);
    };
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const nodes = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (n) => n.offsetParent !== null || n === document.activeElement,
    );
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const current = normalizePath(pathname);

  return (
    <div className="lg:hidden">
      <button
        ref={openerRef}
        type="button"
        className="menu-button"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg width="26" height="14" viewBox="0 0 26 14" fill="none" aria-hidden="true">
          <path d="M0 1h26M0 13h26" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="mobile-menu"
        data-open={open}
        inert={!open}
        onKeyDown={onKeyDown}
      >
        <div className="px-gutter">
          <div className="mx-auto flex h-[var(--header-h)] max-w-[120rem] items-center justify-between border-b-2 border-ink">
            <Link href="/" aria-label="Elivatr" className="inline-flex min-h-11 items-center">
              <Image src={logo.src} alt="Elivatr" width={logo.width} height={logo.height} className="h-auto w-[7.5rem]" />
            </Link>
            <button ref={closeRef} type="button" className="menu-button" aria-label="Close menu" onClick={() => close()}>
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                <path d="m2 2 18 18M20 2 2 20" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </div>
        </div>

        <div className="container-site flex flex-1 flex-col gap-10 pb-10 pt-8 md:grid md:grid-cols-2 md:gap-x-[var(--gutter)]">
          <nav aria-label="Menu">
            <ul className="m-0 list-none p-0">
              {items.map((it) =>
                it.isGroup ? (
                  <li key={it.key}>
                    <button
                      type="button"
                      className="mobile-menu__row"
                      aria-expanded={servicesOpen}
                      aria-controls={subId}
                      onClick={() => setServicesOpen((v) => !v)}
                    >
                      <span>{it.label}</span>
                      <svg
                        width="18" height="12" viewBox="0 0 12 8" fill="none" aria-hidden="true"
                        style={{ transform: servicesOpen ? "rotate(180deg)" : undefined, transition: "transform .3s" }}
                      >
                        <path d="M1 1.5 6 6.5l5-5" stroke="currentColor" strokeWidth="1.5" />
                      </svg>
                    </button>
                    <div id={subId} className="mobile-menu__sub" data-open={servicesOpen}>
                      <ul inert={!servicesOpen}>
                        {services.map((s) => (
                          <li key={s.href}>
                            <Link href={s.href} aria-current={current === s.href ? "page" : undefined}>
                              {s.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ) : (
                  <li key={it.key}>
                    <Link
                      href={it.href}
                      className="mobile-menu__row"
                      aria-current={current === it.href ? "page" : undefined}
                    >
                      {it.label}
                    </Link>
                  </li>
                ),
              )}
              <li className="border-t border-ink" aria-hidden="true" />
            </ul>
          </nav>

          <div className="flex flex-col items-start gap-6">
            <a className="cta-button" href={cta.href} target="_blank" rel="noopener noreferrer">
              {cta.label}
            </a>
            {tagline && <p className="text-lead font-medium">{tagline}</p>}
            <div className="flex flex-col">
              {phone && <a className="footer-link" href={phone.href}>{phone.text}</a>}
              {email && <a className="footer-link" href={email.href}>{email.text}</a>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import Image from "next/image";
import Link from "next/link";
import { getNavigation, getOffcanvasContact, getOffcanvasTagline, mailHref, telHref, t } from "@/lib/content";
import { tabKeyForHref } from "@/lib/routes";
import { HeaderNav } from "./header-nav";
import { HeaderState } from "./header-state";
import { MobileMenu } from "./mobile-menu";
import "./shell.css";

/** Sticky header: transparent over the lime hero, solid once scrolled (server wrapper; interactive parts are small client components). */
export function SiteHeader() {
  const nav = getNavigation();
  const contact = getOffcanvasContact(nav);
  const tagline = getOffcanvasTagline(nav);

  const items = nav.items.map((i) => {
    const key = tabKeyForHref(i.href) ?? "work";
    return {
      key,
      label: t(i.label),
      href: i.hasDropdown ? "/#services" : i.href,
      hasDropdown: i.hasDropdown,
    };
  });
  const services = nav.services.map((s) => ({ label: t(s.label), href: s.href }));

  return (
    <header className="site-header" data-top="true">
      <HeaderState />
      <div className="site-header__bar">
        <Link href={nav.logo.href} className="site-header__logo">
          {/* Original wordmark; alt is the brand name (logo is an image with no live alt text) */}
          <Image src={nav.logo.path} alt="Elivatr" width={nav.logo.width} height={nav.logo.height} priority />
        </Link>

        <HeaderNav items={items} services={services} />

        <div className="hidden lg:block">
          <a className="cta-button header-pill" href={nav.cta.href} target="_blank" rel="noopener noreferrer">
            {t(nav.cta.label)}
          </a>
        </div>

        <MobileMenu
          items={nav.mobileMenu.items.map((i) => ({
            key: tabKeyForHref(i.href) ?? "services",
            label: t(i.label),
            href: i.href === "#" ? "/#services" : i.href,
            isGroup: i.href === "#",
          }))}
          services={nav.mobileMenu.services.map((s) => ({ label: t(s.label), href: s.href }))}
          cta={{ label: t(nav.cta.label), href: nav.cta.href }}
          tagline={tagline}
          phone={contact ? { text: contact.phone, href: telHref(contact.phone) } : null}
          email={contact ? { text: contact.email, href: mailHref(contact.email) } : null}
          logo={{ src: nav.logo.path, width: nav.logo.width, height: nav.logo.height }}
        />
      </div>
    </header>
  );
}

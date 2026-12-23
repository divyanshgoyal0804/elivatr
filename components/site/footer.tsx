import Image from "next/image";
import Link from "next/link";
import { getFooter, getNavigation, mailHref, t, telHref } from "@/lib/content";
import { PLATFORM_NAMES, SocialIcon } from "./social-icon";
import "./shell.css";

/** The closing section: a full lime field, the source line at full width, one step to Schedule a Call. */
export interface HomeClosing { heading: string; subheading: string; text: string }

export function SiteFooter({ home }: { home?: HomeClosing }) {
  const f = getFooter();
  const nav = getNavigation();
  const { phone, email, address } = f.contact;

  return (
    <footer className="site-footer on-lime">
      <div className="container-site">
        {home ? (
          /* Home: the contact call to action and the closer are ONE composition: the lockup, then the closer's line as its lead. */
          <>
            <h2 className="display site-footer__h site-footer__h--home fit-h" data-reveal="wipe">
              <span className="site-footer__h1">{home.subheading}</span>{" "}
              <span className="site-footer__h2">{home.heading}</span>
            </h2>
            <div className="site-footer__lead">
              <p className="site-footer__lead-sub">{t(f.heading)}</p>
              <p className="site-footer__lead-text">{home.text}</p>
            </div>
          </>
        ) : (
          <h2 className="display site-footer__h fit-h" data-reveal="wipe">{t(f.heading)}</h2>
        )}

        <div className="site-footer__row">
          <a className="cta-button cta-button--lg justify-self-start" href={f.cta.href} target="_blank" rel="noopener noreferrer">
            {t(f.cta.label)}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </a>

          <dl>
            <div>
              <dt>{t(phone.label)}</dt>
              <dd className="site-footer__big">
                <a className="footer-link" href={telHref(t(phone.value))}>{t(phone.value)}</a>
              </dd>
            </div>
            <div>
              <dt>{t(email.label)}</dt>
              <dd className="site-footer__big">
                <a className="footer-link" href={mailHref(t(email.value))}>{t(email.value)}</a>
              </dd>
            </div>
            <div>
              <dt>{t(address.label)}</dt>
              <dd className="text-lead font-medium">{t(address.value)}</dd>
            </div>
          </dl>
        </div>

        <nav aria-label="Footer">
          <ul className="site-footer__nav">
            {f.links.map((l) => (
              <li key={l.href}>
                <Link className="footer-link" href={l.href}>{t(l.label)}</Link>
              </li>
            ))}
            <li>
              <a className="footer-link" href={nav.whatsappWidget.href} target="_blank" rel="noopener noreferrer">
                {t(nav.whatsappWidget.label)}
              </a>
            </li>
          </ul>
        </nav>
        <ul className="site-footer__social">
          {f.social.map((s) => (
            <li key={s.href}>
              <a href={s.href} aria-label={PLATFORM_NAMES[s.platform] ?? s.platform} target="_blank" rel="noopener noreferrer">
                <SocialIcon platform={s.platform} />
              </a>
            </li>
          ))}
        </ul>

        <div className="site-footer__base">
          <Image src={f.wordmark.path} alt="Elivatr" width={f.wordmark.width} height={f.wordmark.height} />
          <p>{t(f.legal)}</p>
          <a className="site-footer__top" href="#main" aria-label="Back to top">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><path d="M12 20V4m0 0-6 6m6-6 6 6" stroke="currentColor" strokeWidth="2.5" /></svg>
          </a>
        </div>
      </div>
    </footer>
  );
}

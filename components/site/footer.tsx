import Image from "next/image";
import Link from "next/link";
import { getFooter, getNavigation, mailHref, t, telHref } from "@/lib/content";
import { PLATFORM_NAMES, SocialIcon } from "./social-icon";

// WhatsApp click-to-chat number from the live homepage widget (REPORT §4): wa.me/919310766684
const WHATSAPP_HREF = "https://wa.me/919310766684";

export function SiteFooter() {
  const f = getFooter();
  const nav = getNavigation();
  const { phone, email, address } = f.contact;

  return (
    <footer className="mt-section">
      <div className="container-site">
        <hr className="rule-bold" />
        <div className="grid-site gap-y-12 pb-10 pt-12 md:pt-16">
          <div className="col-span-4 md:col-span-8">
            <h2 className="text-display">{t(f.heading)}</h2>
            <a
              className="cta-button mt-8"
              href={f.cta.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t(f.cta.label)}
            </a>
          </div>

          <dl className="col-span-4 m-0 flex flex-col gap-6 md:col-span-4">
            <div>
              <dt className="text-small font-semibold">{t(phone.label)}</dt>
              <dd className="m-0 text-subheading font-medium">
                <a className="footer-link" href={telHref(t(phone.value))}>{t(phone.value)}</a>
              </dd>
            </div>
            <div>
              <dt className="text-small font-semibold">{t(email.label)}</dt>
              <dd className="m-0 text-subheading font-medium">
                <a className="footer-link" href={mailHref(t(email.value))}>{t(email.value)}</a>
              </dd>
            </div>
            <div>
              <dt className="text-small font-semibold">{t(address.label)}</dt>
              <dd className="m-0 text-body">{t(address.value)}</dd>
            </div>
          </dl>
        </div>

        <hr className="rule" />
        <div className="grid-site items-start gap-y-6 py-6">
          <nav aria-label="Footer" className="col-span-4 md:col-span-8">
            <ul className="m-0 flex list-none flex-wrap gap-x-8 p-0">
              {f.links.map((l) => (
                <li key={l.href}>
                  <Link className="footer-link" href={l.href}>{t(l.label)}</Link>
                </li>
              ))}
              <li>
                <a className="footer-link" href={WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
                  {t(nav.whatsappWidget.label)}
                </a>
              </li>
            </ul>
          </nav>
          <ul className="col-span-4 m-0 flex list-none gap-1 p-0 md:col-span-4 md:justify-end">
            {f.social.map((s) => (
              <li key={s.href}>
                <a
                  href={s.href}
                  aria-label={PLATFORM_NAMES[s.platform] ?? s.platform}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 w-11 items-center justify-center"
                >
                  <SocialIcon platform={s.platform} />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid-site items-end gap-y-6 pb-8 pt-6 md:pt-12">
          <Image
            className="col-span-4 h-auto w-[clamp(11rem,8rem+16vw,28rem)] md:col-span-6"
            src={f.wordmark.path}
            alt="Elivatr"
            width={f.wordmark.width}
            height={f.wordmark.height}
          />
          <p className="col-span-4 m-0 text-small md:col-span-6 md:justify-self-end">{t(f.legal)}</p>
        </div>
      </div>
    </footer>
  );
}

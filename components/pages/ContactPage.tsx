import Image from "next/image";
import { itemsOf, loadPageByPath, manifestMediaSrc, sectionById, type PageItem } from "@/lib/content/pages";
import { getFooter, mailHref, telHref } from "@/lib/content";
import { newFormToken } from "@/lib/forms/server";
import { corrected } from "@/lib/content/owner-corrections";
import { ContactForm } from "./forms";
import { MapFrame } from "./MapFrame";
import "./pages.css";

export function ContactPage() {
  const page = loadPageByPath("/contact/");
  const sec = (id: string) => sectionById(page, id)!.items;
  const h1 = sec("6189347a")[0]!;
  const intro = sec("cc68f3f")[0]!;
  const enquiryH = sec("12027d6")[0]!;
  const [email, phone] = sec("1321a03") as [PageItem & { text: string }, PageItem & { text: string }];
  const call = sec("a87587b")[0]!;
  const formH = sec("2506ac2")[0]!;
  const f = sec("30546199");
  const labels = f.filter((i) => i.role === "label").map((i) => i.text!);
  const options = f.filter((i) => i.role === "paragraph").map((i) => i.text!);
  const submit = f.find((i) => i.role === "button")!.text!;
  const [name, company, phoneL, emailL, servicesL, budget, link, message] = labels as [string, string, string, string, string, string, string, string];
  const banner = itemsOf(page).find((i) => i.role === "image")!;
  const embed = itemsOf(page).find((i) => i.role === "embed");
  const mapName = getFooter().contact.address.value.text; // accessible name = the source address text
  const mapSrc = embed ? manifestMediaSrc(embed.src) : null;
  return (
    <main id="main" tabIndex={-1} className="pg pg-under">
      <header className="po on-lime">
        <div className="container-site po__in">
          <h1 className="display po__h" data-reveal="lines" style={{ textTransform: "uppercase" }}>{h1.text}</h1>
          <p className="po__lead">{intro.text}</p>
        </div>
      </header>
      <div className="pg-banner">
        <Image src={banner.path!} alt={banner.text ?? ""} width={banner.width!} height={banner.height!} sizes="100vw" priority />
      </div>
      <div className="pg-split">
        <aside className="pg-contact__aside on-bone">
          <h2 className="display pg-contact__ah">{enquiryH.text}</h2>
          <ul className="pg-contact__list">
            <li><a className="footer-link" href={mailHref(corrected(email.text))}>{corrected(email.text)}</a></li>
            <li><a className="footer-link" href={telHref(phone.text)}>{phone.text}</a></li>
          </ul>
          <a className="cta-button cta-button--lime cta-button--lg pg-contact__call" href={call.href} target="_blank" rel="noopener noreferrer" style={{ textTransform: "uppercase" }}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            {call.text}
          </a>
        </aside>
        <section className="pg-contact__form on-ink" aria-labelledby="cf-h">
          <h2 id="cf-h" className="display pg-contact__fh">{formH.text}</h2>
          <ContactForm token={newFormToken("contact")} services={options} labels={{ name, company, phone: phoneL, email: emailL, services: servicesL, budget, link, message, submit }} />
        </section>
      </div>
      {mapSrc ? (
        <div className="pg-map">
          <MapFrame src={mapSrc} title={mapName} />
        </div>
      ) : null}
    </main>
  );
}

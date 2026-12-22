import Image from "next/image";
import { itemsOf, loadPageByPath, manifestMediaSrc, sectionById, type PageItem } from "@/lib/content/pages";
import { getFooter, mailHref, telHref } from "@/lib/content";
import { newFormToken } from "@/lib/forms/server";
import { ContactForm } from "./forms";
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
    <main id="main" tabIndex={-1} className="pg">
      <div className="pg-banner container-site">
        <Image src={banner.path!} alt={banner.text ?? ""} width={banner.width!} height={banner.height!} sizes="(min-width:1920px) 1840px, 100vw" priority />
      </div>
      <header className="container-site pg-contact__head">
        <h1 className="text-display-lg" style={{ textTransform: "uppercase" }}>{h1.text}</h1>
        <p className="text-lead">{intro.text}</p>
      </header>
      <div className="container-site grid-site pg-contact">
        <aside className="col-span-4 md:col-span-4 pg-contact__aside">
          <h2 className="text-subheading">{enquiryH.text}</h2>
          <ul className="pg-contact__list">
            <li><a href={mailHref(email.text)}>{email.text}</a></li>
            <li><a href={telHref(phone.text)}>{phone.text}</a></li>
          </ul>
          <a className="cta-button pg-contact__call" href={call.href} target="_blank" rel="noopener noreferrer" style={{ textTransform: "uppercase" }}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
            {call.text}
          </a>
        </aside>
        <section className="col-span-4 md:col-span-7 md:col-start-6" aria-labelledby="cf-h">
          <h2 id="cf-h" className="text-heading pg-contact__fh">{formH.text}</h2>
          <ContactForm token={newFormToken("contact")} services={options} labels={{ name, company, phone: phoneL, email: emailL, services: servicesL, budget, link, message, submit }} />
        </section>
      </div>
      {mapSrc ? (
        <div className="container-site pg-map">
          <div className="pg-map__frame">
            <iframe src={mapSrc} title={mapName} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
          </div>
        </div>
      ) : null}
    </main>
  );
}

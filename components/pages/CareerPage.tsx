import Image from "next/image";
import { itemsOf, loadPageByPath, sectionById, type PageItem } from "@/lib/content/pages";
import { mailHref } from "@/lib/content";
import { newFormToken } from "@/lib/forms/server";
import { CareerForm } from "./forms";
import "./pages.css";

export function CareerPage() {
  const page = loadPageByPath("/career/");
  const sec = (id: string) => sectionById(page, id)!.items;
  const h1 = sec("4ba0b9fc")[0]!;
  const [p1, p2] = sec("2948f941") as [PageItem, PageItem];
  const p2Text = p2.text!;
  const formH = sec("5392013")[0]!;
  const upload = sec("cc71ebb");
  const resume = upload.find((i) => i.role === "label")!.text!;
  const submit = upload.find((i) => i.role === "button")!.text!;
  const fields = sectionById(page, "(none)")!.items.filter((i) => i.role === "label").map((i) => i.text!) as [string, string, string, string];
  const beliefH = sec("308e76d")[0]!;
  const beliefs = ["690e4f22", "6e99c556", "5491832f", "1b8e8958"].map(sec);
  const banner = itemsOf(page).find((i) => i.role === "image")!;
  // "You can email your resume at hr@elivatr.com": the visible address is linked as written.
  const m = /([\w.+-]+@[\w-]+\.[\w.-]+)/.exec(p2Text);
  return (
    <main id="main" tabIndex={-1} className="pg pg-under">
      <header className="po on-lime">
        <div className="container-site po__in">
          <h1 className="display po__h po__h--xl" data-reveal="lines">{h1.text}</h1>
          <div className="pg-career__intro">
            <p className="po__lead">{p1.text}</p>
            <p>
              {m ? (
                <>
                  {p2Text.slice(0, m.index)}
                  <a className="pg-link" href={mailHref(m[1]!)}>{m[1]}</a>
                  {p2Text.slice(m.index + m[1]!.length)}
                </>
              ) : (
                p2Text
              )}
            </p>
          </div>
        </div>
      </header>
      <div className="pg-banner">
        <Image src={banner.path!} alt={banner.text ?? ""} width={banner.width!} height={banner.height!} sizes="100vw" />
      </div>

      <section className="ps on-ink pg-career" aria-labelledby="ck-h">
        <div className="container-site pg-career__grid">
          <h2 id="ck-h" className="display pg-contact__fh">{formH.text}</h2>
          <CareerForm
            token={newFormToken("career")}
            labels={{ name: fields[0], email: fields[1], phone: fields[2], jobProfile: fields[3], resume, submit }}
          />
        </div>
      </section>

      <section className="ps on-ink" aria-labelledby="bel-h">
        <div className="container-site">
          <h2 id="bel-h" className="display ps__h" data-reveal="wipe">{beliefH.text}</h2>
          <ul className="pg-beliefs">
            {beliefs.map((b) => (
              <li key={b[0]!.src}>
                <h3 className="display pg-beliefs__h">{b[0]!.text}</h3>
                <p>{b[1]!.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}

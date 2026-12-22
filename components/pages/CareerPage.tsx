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
    <main id="main" tabIndex={-1} className="pg">
      <div className="pg-banner container-site">
        <Image src={banner.path!} alt={banner.text ?? ""} width={banner.width!} height={banner.height!} sizes="(min-width:1920px) 1840px, 100vw" />
      </div>

      <header className="container-site grid-site pg-head">
        <h1 className="text-display-lg col-span-4 md:col-span-9">{h1.text}</h1>
        <div className="col-span-4 md:col-span-5 md:col-start-8 pg-career__intro">
          <p className="text-lead">{p1.text}</p>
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
      </header>

      <div className="container-site grid-site pg-career">
        <section className="col-span-4 md:col-span-7 md:col-start-6" aria-labelledby="ck-h">
          <h2 id="ck-h" className="text-heading pg-contact__fh">{formH.text}</h2>
          <CareerForm
            token={newFormToken("career")}
            labels={{ name: fields[0], email: fields[1], phone: fields[2], jobProfile: fields[3], resume, submit }}
          />
        </section>
      </div>

      <section className="container-site pg-sec" aria-labelledby="bel-h">
        <hr className="rule-bold" />
        <h2 id="bel-h" className="text-display pg-sec__h">{beliefH.text}</h2>
        <ul className="pg-beliefs">
          {beliefs.map((b) => (
            <li key={b[0]!.src}>
              <h3 className="text-subheading">{b[0]!.text}</h3>
              <p>{b[1]!.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

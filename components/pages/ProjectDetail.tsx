import Image from "next/image";
import { itemsOf, loadPageByPath } from "@/lib/content/pages";
import { VtReady } from "./vt";
import "./pages.css";

/** Work detail: title, brief, then every original image in sequence at full width / native aspect ratio. */
export function ProjectDetail({ path }: { path: string }) {
  const page = loadPageByPath(path);
  const items = itemsOf(page);
  const h1 = items.find((i) => i.role === "heading")!;
  const brief = items.find((i) => i !== h1 && (i.role === "paragraph" || i.role === "heading" || i.role === "title"));
  const media = items.filter((i) => i.role === "image" && i.path);
  return (
    <main id="main" tabIndex={-1} className="pg pg-project">
      <VtReady />
      <header className="container-site grid-site pg-project__head">
        <h1 className="text-display col-span-4 md:col-span-9">{h1.text}</h1>
        {brief ? <p className="text-lead col-span-4 md:col-span-6 md:col-start-7 pg-project__brief">{brief.text}</p> : null}
      </header>
      <div className="pg-project__media container-site">
        {media.map((m, i) => (
          <figure key={m.src} className="pg-project__fig">
            <Image
              src={m.path!}
              alt={m.text ?? ""}
              width={m.width!}
              height={m.height!}
              sizes="(min-width:1920px) 1840px, 100vw"
              priority={i === 0}
              style={i === 0 ? { viewTransitionName: "work-hero" } : undefined}
            />
          </figure>
        ))}
      </div>
    </main>
  );
}

import Image from "next/image";

export interface ClientLogo {
  path: string;
  width: number;
  height: number;
  alt: string;
}

export function Clients({ heading, logos }: { heading: string; logos: ClientLogo[] }) {
  return (
    <section className="clients container-site" aria-labelledby="clients-h">
      <hr className="rule" />
      <div className="grid-site">
        <h2 id="clients-h" className="text-subheading col-span-4 md:col-span-3 clients__h">
          {heading}
        </h2>
        <ul className="clients__grid col-span-4 md:col-span-9">
          {logos.map((l, i) => (
            <li key={l.path + i} className="clients__cell">
              <Image src={l.path} alt={l.alt} width={l.width} height={l.height} sizes="(min-width: 1024px) 14vw, 40vw" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

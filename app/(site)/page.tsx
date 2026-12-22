import { ServicesStage } from "@/components/site/motion/ServicesStage";
import { Hero } from "@/components/home/Hero";
import { StudioIntro } from "@/components/home/StudioIntro";
import { Clients } from "@/components/home/Clients";
import { Process } from "@/components/home/Process";
import { Work } from "@/components/home/Work";
import { Testimonials } from "@/components/home/Testimonials";
import { LatestPosts } from "@/components/home/LatestPosts";
import { ContactCta } from "@/components/home/ContactCta";
import type { Metadata } from "next";
import { getBlogCardRules, getHome, getPageSeo, getProjectTitleByPath, getServicesSequence } from "@/lib/content";
import "@/components/home/home.css";

export const dynamic = "force-dynamic"; // blog data is read per request (tagged unstable_cache)

export function generateMetadata(): Metadata {
  const seo = getPageSeo("/"); // live homepage title / description (og title is the clean one)
  if (!seo) return {};
  return {
    title: { absolute: seo.title },
    ...(seo.description ? { description: seo.description } : {}),
    alternates: { canonical: "https://elivatr.com/" },
    openGraph: { title: seo.title, ...(seo.description ? { description: seo.description } : {}), siteName: "Elivatr", type: "website", url: "https://elivatr.com/" },
  };
}

export default function Home() {
  const home = getHome();
  const services = getServicesSequence();

  // The live hero slider repeats its first image at the end; keep each distinct slide once.
  const seen = new Set<string>();
  const slides = home.hero.slider
    .filter((s) => {
      const k = s.path + "|" + s.text;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((s) => ({ path: s.path, width: s.width, height: s.height, alt: s.text, href: s.href }));

  return (
    <main id="main" tabIndex={-1}>
      <Hero heading={home.hero.heading.text} subheading={home.hero.subheading.text} slides={slides} />
      <StudioIntro
        label={home.core.label.text}
        text={home.core.text.text}
        linkLabel={home.core.link.label.text}
        linkHref={home.core.link.href}
      />
      <section id="services" className="svc" aria-labelledby="services-heading">
        <ServicesStage heading={services.heading} panels={services.panels} />
      </section>
      <Clients
        heading={home.clients.heading.text}
        logos={home.clients.logos.map((l) => ({ path: l.path, width: l.width, height: l.height, alt: l.text }))}
      />
      <Process
        heading={home.process.heading.text}
        steps={home.process.steps.map((s) => ({ number: s.number.text, title: s.title.text, text: s.text.text }))}
      />
      <Work
        heading={home.work.heading.text}
        tiles={home.work.tiles.map((t) => ({
          path: t.path,
          width: t.width,
          height: t.height,
          alt: t.text,
          href: t.href,
          title: getProjectTitleByPath(t.href),
        }))}
      />
      <div className="home-end">
        <div className="home-end__cover">
          <Testimonials
            heading={home.testimonialsHeading.text}
            items={home.testimonials.map((x) => ({
              quote: x.quote.text,
              name: x.name.text,
              nameTransform: (x.name as { textTransform?: string }).textTransform,
              title: x.title.text,
              image: { path: x.image.path, width: x.image.width, height: x.image.height, alt: x.image.text },
            }))}
          />
          <LatestPosts heading={home.blogHeading.text} {...getBlogCardRules()} />
        </div>
        <ContactCta
          heading={home.contactCta.heading.text}
          subheading={home.contactCta.subheading.text}
          text={home.contactCta.text.text}
          buttonLabel={home.contactCta.button.label.text}
          buttonHref={home.contactCta.button.href}
        />
      </div>
    </main>
  );
}

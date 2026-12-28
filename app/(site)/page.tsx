import { Hero } from "@/components/home/Hero";
import { Core } from "@/components/home/Core";
import { Services } from "@/components/home/Services";
import { Clients } from "@/components/home/Clients";
import { Process } from "@/components/home/Process";
import { Work } from "@/components/home/Work";
import { Testimonials } from "@/components/home/Testimonials";
import { LatestPosts } from "@/components/home/LatestPosts";
import type { Metadata } from "next";
import { getBlogCardRules, getHome, getPageSeo, getProjectTitleByPath, getServicesSequence } from "@/lib/content";

/** One real Elivatr artwork per service panel. None of these files appears anywhere else on the home page (no repeated images). */
const SERVICE_PANEL_ART: Record<string, { path: string; width: number; height: number; bg: [string, string] }> = {
  "/brand-identity/": { path: "/media/source/2024-03-Slide-1.webp", width: 1600, height: 900, bg: ["#224085", "#224085"] },
  "/packaging-design/": { path: "/media/source/2025-08-Fineart-2.webp", width: 1550, height: 850, bg: ["#daaefa", "#dbbee9"] },
  "/social-media-marketing/": { path: "/media/source/2024-03-WhatsApp-Image-2026-09-18-at-17.41.56-1.webp", width: 1536, height: 1024, bg: ["#ede9dd", "#e6e2d7"] },
  "/website-development/": { path: "/media/source/2024-03-Slide-5.webp", width: 1600, height: 900, bg: ["#cececf", "#c8c8ca"] },
  "/google-meta-ads/": { path: "/media/source/2024-03-WhatsApp-Image-2026-09-18-at-17.41.57-1.webp", width: 1536, height: 1024, bg: ["#ece9dd", "#eeeade"] },
};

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
  // Owner rule: no image renders twice on a page. An artwork shown in Work is not repeated in the hero stage;
  // its (identical) source alt text moves to the Work tile so no source text is lost.
  const tilePaths = new Set(home.work.tiles.map((t) => t.path));
  const heroSlides = slides.filter((s) => !tilePaths.has(s.path));
  const absorbed = new Map(slides.filter((s) => tilePaths.has(s.path)).map((s) => [s.path, s.alt]));

  return (
    <main id="main" tabIndex={-1} className="home-main">
      <Hero
        heading={home.hero.heading.text}
        subheading={home.hero.subheading.text}
        ctaLabel={home.contactCta.button.label.text}
        ctaHref={home.contactCta.button.href}
        slides={heroSlides}
      />
      <Core
        label={home.core.label.text}
        text={home.core.text.text}
        linkLabel={home.core.link.label.text}
        linkHref={home.core.link.href}
      />
      <section id="services" className="svc" aria-labelledby="services-heading">
        <Services heading={services.heading} panels={services.panels.map((p) => ({ ...p, art: SERVICE_PANEL_ART[p.href] ?? null }))} />
      </section>
      <Work
        heading={home.work.heading.text}
        tiles={home.work.tiles.map((t) => ({
          path: t.path,
          width: t.width,
          height: t.height,
          alt: absorbed.get(t.path) ?? t.text,
          keepAlt: absorbed.has(t.path),
          href: t.href,
          title: getProjectTitleByPath(t.href),
        }))}
      />
      <Clients
        heading={home.clients.heading.text}
        // one-colour transparent derivatives of the same logos (scripts/make-derived-assets.mjs): no blend mode, so they stay knocked out on lime in every motion state
        logos={home.clients.logos.map((l) => ({ path: l.path.replace("/media/source/", "/media/derived/logos/"), width: l.width, height: l.height, alt: l.text }))}
      />
      <Process
        heading={home.process.heading.text}
        steps={home.process.steps.map((s) => ({ number: s.number.text, title: s.title.text, text: s.text.text }))}
      />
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
    </main>
  );
}

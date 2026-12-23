/**
 * Artwork per service-page topic (owner rule 2026-12-23: no repeated images).
 * The live site reused two stock photos (services1 / services2) in every sub-section. Here each of those two appears
 * at most once per page; every other slot is a distinct real Elivatr image from public/media/source, or none (typographic).
 * Index = topic order on the page. Alt comes from the page's own source entry when it has one, else "" (decorative).
 */
export interface Art { path: string; width: number; height: number }

const S = "/media/source/";
const a = (file: string, width: number, height: number): Art => ({ path: S + file, width, height });
const svc1 = a("2024-03-services1.webp", 1600, 490);
const svc2 = a("2024-03-services2.webp", 1600, 490);
const wa = (n: string) => a(`2026-11-WhatsApp-Image-2026-11-04-at-${n}.webp`, 1600, 520);
const wb = (n: string, w: number, h: number) => a(`2024-03-WhatsApp-Image-2026-09-18-at-17.41.${n}.webp`, w, h);

export const SERVICE_ART: Record<string, Art[][]> = {
  "/packaging-design/": [
    [a("2025-08-Chandigarh-Sweets-2.webp", 1550, 850), svc1],
    [a("2025-08-Nasha-Nawab.webp", 1550, 850)],
    [a("2025-08-Fineart-2.webp", 1550, 850)],
    [a("2026-02-Blum_strawberry_Ice_cream_Packaging_Design_company_in_delhincr_India.webp", 1536, 1024), svc2],
    [a("2026-02-Blum_Ice_cream_Blueberry_Packaging_Design-Branding_Project_in_delhincr_India.webp", 1536, 1024)],
    [a("2025-08-Elivatr_creative_agency_noida_delhi_ncr.webp", 1550, 850)],
  ],
  "/brand-identity/": [
    [a("2024-03-Slide-1.webp", 1600, 900)],
    [a("2024-03-Slide-10.webp", 1600, 900), svc1],
    [a("2024-03-Slide-5.webp", 1600, 900)],
    [a("2024-03-13-100.webp", 1600, 900)],
    [a("2024-03-Slide-2-1.webp", 1600, 900), svc2],
    [a("2024-03-Slide-4.webp", 1600, 900)],
  ],
  "/website-development/": [
    [a("2024-03-13-100.webp", 1600, 900), svc1],
    [],
    [],
    [wa("03.57.35-1"), svc2],
    [],
    [],
  ],
  "/social-media-marketing/": [
    [wb("56-1", 1536, 1024), svc1],
    [wb("57-1", 1536, 1024)],
    [wa("03.57.34-2")],
    [wa("22.02.54"), svc2],
    [wb("55", 1600, 1066)],
    [wa("03.57.35-1"), wa("03.57.35-2"), wa("03.57.34"), wa("03.57.35")],
  ],
  "/seo/": [
    [svc1],
    [svc2],
    [],
    [wb("56-1", 1536, 1024)],
    [a("2026-12-WhatsApp-Image-2026-12-12-at-1.15.40-PM.webp", 1600, 975)],
    [wb("57", 1600, 533)],
  ],
  "/google-meta-ads/": [
    [wb("57-1", 1536, 1024), svc1],
    [wa("03.57.34")],
    [],
    [wa("22.02.54")],
    [svc2],
    [a("2026-12-WhatsApp-Image-2026-12-12-at-1.15.40-PM.webp", 1600, 975)],
  ],
};

/** Lead artwork paired with each service page's giant heading. Never an image already used in that page's topics (no repeated images). */
export const SERVICE_LEAD: Record<string, Art> = {
  "/packaging-design/": a("2025-08-Saldah-AD-1.webp", 1550, 850),
  "/brand-identity/": a("2024-03-Slide-6.webp", 1600, 900),
  "/website-development/": a("2024-03-Slide-7.webp", 1600, 900),
  // the social creative-post plate (the page owns it; it moved here from a topic slot) is shown whole, never cropped through lettering
  "/social-media-marketing/": wa("03.57.34-1"),
  "/seo/": a("2024-03-13-100.webp", 1600, 900),
  "/google-meta-ads/": wa("03.57.35-2"),
};

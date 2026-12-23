# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Business owners, founders and marketing heads deciding which agency to hire for brand, packaging, social, web or ads work. Confirmed audience: a mix — consumer/D2C product brands, local service businesses, and startups. They arrive comparing agencies, look at the work first, then check services, proof (clients, testimonials) and how to get in touch (Schedule a Call, phone, WhatsApp, contact form).

A second, private audience: the Elivatr team writing blog posts in the admin CMS (out of scope for public redesign rounds).

## Product Purpose

The public website for Elivatr, a creative-marketing agency in Noida (Delhi NCR, India). It must make visitors believe Elivatr is a top-tier studio and convert them into enquiries. Success = enquiries (calls scheduled, contact form, WhatsApp) and visitors exploring the work.

## Positioning

Hero line (source): "Elevating startups and growing businesses" / "We build brands that win attention, create demand, and deliver measurable revenue growth." Strongest differentiator on hand is the packaging work (whisky, snacks, sweets, ice cream, acrylic colours) alongside full-service brand, social, web and ads.

## Capabilities and Constraints

- Services (homepage sequence, source order): 01 Brand Identity, 02 Packaging Design, 03 Social Media, 04 Website Development, 05 Advertising. Service detail pages: brand-identity, packaging-design, seo, google-meta-ads.
- Pages: home, work (+ project detail pages at root slugs), about, services, case studies (About Intraglobe), contact, career, blog (+ articles, archives, search), privacy policy, terms.
- **Copy is binding: every public word stays verbatim from elivatr.com** (user confirmed 2026-12-23: "keep words, redo design"). Each text in `content/site/*.json` carries a manifest `src`; `npm run verify:content` must keep passing. Layout, structure, ordering of sections, visuals and motion are free to change. New visible language only for a11y/system feedback; otherwise icons with accessible names.
- No invented numbers, awards, clients, metrics or testimonials.
- Stack is fixed: Next.js 15 App Router, Tailwind v4, GSAP + ScrollTrigger, self-hosted fonts. Blog CMS and admin must keep working; editor and article share `styles/article.css`.
- Reduced motion, no-JS and short viewports must show all content.

## Brand Commitments

- Name and wordmark "elivatr" (logo assets in `public/media/source/2024-03-Elivatr-Logo-*`) must be preserved.
- Brand colours in use: Ink #2D2D2D, Red #E31E27, Lime #C1F915 on white. The user has asked for a redesign that does not read as a copy of the current site; the colour roles may be re-weighted in the new direction, the wordmark may not be altered.

## Evidence on Hand

- Project artwork: `content/site/work.json` and `content/site/work/*.json` (Saldah whisky, Nasha Nawab whisky, Fineart acrylic colours, Chandigarh sweets, Blum ice cream, snacks), images in `public/media/source/` (185 files).
- 19 client logos (`home.json` clients), 8 named testimonials with titles and photos.
- One case study (About Intraglobe). Two blog posts in the DB.
- No showreel video, no awards, no stats/metrics: none may be fabricated.

## Product Principles

1. The work sells: artwork gets the space and the first look.
2. Every word is Elivatr's own; design does the persuading, never invented copy.
3. Premium but approachable: a top-tier studio feel that still reads as accessible to a local business owner.
4. Every page ends one step from an enquiry.

## Accessibility & Inclusion

WCAG 2.2 AA; full content with reduced motion and without JS; keyboard-operable navigation and carousels.

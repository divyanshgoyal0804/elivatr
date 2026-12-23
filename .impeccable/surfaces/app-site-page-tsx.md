---
version: 1
slug: "app-site-page-tsx"
primary_target: "app/(site)/page.tsx"
related_targets: ["app/(site)/layout.tsx"]
---

# Surface brief: Elivatr public site (all public routes)

Scope: every public route under app/(site) plus the shared header and footer. The admin and editor are out of scope. Mode: Persuade (the home and service pages); Experience (the work and project pages); Read (blog articles and legal pages: same world, quiet).
Audience: a mix of D2C brands, local service businesses and startups choosing an agency. Action: Schedule a Call / contact. Proof: packaging and brand artwork, 19 client logos, 8 testimonials. Constraint: every word verbatim (`content/site`, verify:content).
User pin (2026-12-23): build it the way the top agencies in the industry build theirs, meant for business; it must not feel like the old elivatr.com (white page, hairlines, ink lists). The category standard, executed at full fidelity, beats the roll.

## Direction contract

THESIS: A top-tier studio site where Elivatr's artwork and its brand lime do the persuading at full scale. It refuses the old white page of hairline lists and small thumbnails.

OWN-WORLD:
- Ground: three full fields alternate by section: drenched lime #C1F915 with ink #141414 type, near-black #111 for the work, and warm white #F4F4EF for reading. No hairline-rule lists.
- Red #E31E27 appears only as a small live dot or the focus ring.
- Display type: heavy, expanded grotesk caps (Archivo, wdth 112–125, wght 800–900) with tight tracking. Body: Hanken Grotesk. Buttons are fat pills in ink or lime. Images are full-bleed or large, with no rounded cards.

STORY: Visitors see in seconds that this is a serious creative studio. The work sells it, the clients and testimonials confirm it, and every section ends one step from Schedule a Call.

FIRST VIEWPORT:
- Full-screen lime field. The source hero heading runs across the full width in expanded black caps at 11–13vw, with one packaging artwork set inline as a window between its words.
- The subheading and an ink "Schedule a Call" pill sit lower left. The nav is minimal (wordmark, a menu button and a call pill).
- On scroll, the inline window grows to a full-bleed dark stage. The hero artworks change with scroll progress, never on autoplay.

FORM: the category standard (an award-grade agency studio site), pinned by the user; my ordered list was not used. Signatures:
- The hero window expands into a work stage.
- The Services become a pinned scroll stack: full-viewport lime and ink panels with giant numerals, each sliding over the last.
- Work rows reveal the image as the cursor moves over them.
- There is a client logo marquee (paused under reduced motion), plus Lenis-grade smooth native scroll and page transitions.

seed: 287c8aa63605691c (roll overridden by the user's pin: canon)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance


Nav adaptation (lead ruling 2026-12-23): desktop keeps the full source nav links beside the wordmark and call pill, because PRODUCT.md's visitors check work, services, proof and contact directly; phones use the menu button.

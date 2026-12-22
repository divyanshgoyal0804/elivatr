# Navigation reference

## A. Elivatr live header (https://elivatr.com/, inspected at 1440×900 and 390×844)

**Desktop.** Header (`<header id="swm-header">`, Elementor sticky container) is `position: fixed; top: 0`, white background, 100px high, 40px horizontal padding, with a ~2px black rule along its bottom edge inset by the padding. It stays visible while the Services stage is pinned. Left: logo image (280×58 `Elivatr-Logo-Black-1.png`, links `/`). Centre, in order: **Work** (/work/), **Services** (href `#`, dropdown parent), **About** (/about/), **Case Studies** (/case-studies/), **Contact** (/contact/). Right: round black hamburger button (`a[href=#offcanvas-custom-1389]`) that opens a right-hand off-canvas panel even on desktop. There is NO Blog link and no Schedule a Call in the header bar. Nav font Geologica 17px/600, black.

**Services dropdown (6 items, order):** 1 Brand Identity (/brand-identity/), 2 Packaging Design (/packaging-design/), 3 Social Media Marketing (/social-media-marketing/), 4 Google/Meta ads (/google-meta-ads/), 5 Website Development (/website-development/), 6 SEO (/seo/). Opens on hover, a white 225px-wide panel with a 1px black border directly under the bar (top 97px), 16px text, items wrap to two lines for long names. The Services parent link itself is `#` (not a destination).

**Home Services panels (5, order):** 01 Brand Identity → /brand-identity/, 02 Packaging Design → /packaging-design/, 03 Social Media → /social-media-marketing/, 04 Website Development → /website-development/, 05 Advertising → /google-meta-ads/. SEO has no panel. Panel titles differ from menu labels (Social Media vs Social Media Marketing, Advertising vs Google/Meta ads). Keep both as separate data.

**Hover states.** Top-level links: colour does not change (stays black); no underline captured. Dropdown item hover: a short ~17px black dash appears before the label and the text shifts right by ~20px, with the colour lightening slightly. Screenshots: `frames/nav-desktop-rest.png`, `nav-desktop-hover-work.png`, `nav-desktop-services-dropdown.png`, `nav-desktop-dropdown-item-hover.png`.

**Off-canvas panel** (`frames/nav-desktop-offcanvas.png`): white panel slides in from the right (~480px wide on desktop), page behind dims, close X top right, Esc closes (`data-esckey=yes`). Contents: logo, tagline "Elevating Startups and Businesses to Build Brands and Unlock Growth.", social icons (Facebook, Instagram, LinkedIn, Behance), a photo, outlined pill button **Schedule a Call →**, phone +91 9310766684, email hello@elivatr.com.

**Phone** (`frames/nav-phone-closed.png`, `nav-phone-open.png`): header shows logo plus the hamburger only. The off-canvas takes ~80% of the width from the right with the same header content, plus the nav list: Work, Services (chevron accordion, expands to the same six), About, Case Studies, Contact. Rows ~42px tall at 18px, with no explicit tap targets beyond that.

**Footer links found:** Schedule a Call → https://calendly.com/thegauravpy (verify before reuse); +919310766684 (href tel:+18884567890, a template placeholder that does NOT match the text); hello@elivatr.com (href mailto:info@loremips.com, also a placeholder that does not match); Instagram elivatr_; LinkedIn company/elivatrs; Facebook elivatr; Behance elivatr; Blog /blog/; Case Studies; Career /career/; Contact; Privacy /privacy-policy/. Terms of Service /terms-of-service/ was not in the footer. Flag the tel/mailto mismatches in the content inventory and use the visible text values.

## B. Digimax (ThemeForest kit) — hierarchy only

The live preview (`full_screen_preview/50428730`) is behind a Cloudflare "Performing security verification" interstitial, so it could not be opened without bypassing the check, which I did not attempt. Fallback used: the item page (https://themeforest.net/item/digimax-digital-marketing-agency-elementor-template-kit/50428730). It lists these page families: Home (variants), About Us, Services, Single Service, Portfolio, Portfolio Detail, Our Team, Pricing Plan, FAQ, Blog Archive, Single Post, Contact Us, 404, plus Header and Footer templates. The listing does not describe the menu itself, so the typical agency-kit pattern is assumed: top tabs Home, About, Services (dropdown to single services), Portfolio (dropdown or detail pages), Blog (archive, single), Contact; one prominent CTA button at the right; a hamburger-style collapsible menu with expandable groups on phones. Page types Digimax has that Elivatr does not (Team, Pricing, FAQ) are not to be imported.

## C. Proposed mapping onto Elivatr's real routes

| Tab | Behaviour | Destinations |
| --- | --- | --- |
| Logo | link | / |
| About | tab | /about/ |
| Services | link to the homepage Services section + separate disclosure button | dropdown of 6: /brand-identity/, /packaging-design/, /social-media-marketing/, /google-meta-ads/, /website-development/, /seo/ (live wording) |
| Work | tab | /work/ and the portfolio detail pages |
| Case Studies | tab | /case-studies/ and details |
| Blog | tab (absent from the live header; present in the footer) | /blog/ and articles |
| Contact | tab | /contact/ |
| Primary CTA | button | Schedule a Call (verified original destination) |
| Footer group | links | Career /career/, Privacy /privacy-policy/, Terms /terms-of-service/, socials, WhatsApp |

Phone: hamburger opens an accordion drawer with the same order, Services expandable, and the CTA at the bottom or top.

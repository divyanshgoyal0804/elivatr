# Elivatr source import report

- **Snapshot date:** 2026-12-22
- **Source:** https://elivatr.com/ (read-only; Playwright Chromium; sequential navigation, ≥1 s between our own requests; no form was submitted)
- **Viewports captured per page:** desktop 1440×900 and phone 390×844
- **Frozen baseline:** `content/source/snapshot-2026-12-22/<slug>/` (page.html, page.phone.html, text.txt, text.phone.txt, desktop.jpg, phone.jpg, seo.json, capture.*.json, states/)
- **Manifest:** `content/source/manifest.json` (5705 blocks) · clones: `clones.json` (2739) · assets: `assets.json` (86 downloaded) · contacts: `contacts.json`

## 1. URLs covered

Sitemap entries by sitemap: post 2, page 22, portfolio 58, cpt_sections 22, category 1, post_tag 2, portfolio_category 10, author 3 (total 120).
Pages snapshotted (desktop+phone): **34**. Sitemap URLs not snapshotted (light status/title check only): **90**.

### 1a. Snapshotted pages

| URL | HTTP | Sitemap | Reachable from home | Classification | Blocks | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| /2026/09/ | 200 | — | yes | archive-reachable | 277 | linked from rendered public site (2026--09--25, author--thegauravpy, blog, category--social-media-marketing) |
| /2026/09/25/ | 200 | — | yes | public-page | 277 | linked from rendered public site (social-media-marketing-agency-in-noida-2) |
| /2026/12/ | 200 | — | yes | archive-reachable | 227 | linked from rendered public site (2026--12--12, author--elivatr, blog, category--social-media-marketing) |
| /2026/12/12/ | 200 | — | yes | public-page | 227 | linked from rendered public site (how-to-choose-the-right-social-media-marketing-agency-in-noida) |
| /about/ | 200 | page | yes | public-page | 217 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /author/elivatr/ | 200 | author | yes | archive-reachable | 228 | linked from rendered public site (2026--12, 2026--12--12, category--social-media-marketing, how-to-choose-the-right-social-media-marketing-agency-in-noida) |
| /author/thegauravpy/ | 200 | author | yes | archive-reachable | 278 | linked from rendered public site (2026--09, 2026--09--25, category--social-media-marketing, social-media-marketing-agency-in-noida-2) |
| /blog/ | 200 | page | yes | public-page | 92 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /blum-ice-cream/ | 200 | page | yes | public-page | 83 | linked from rendered public site (home, work) |
| /brand-identity/ | 200 | page | yes | public-page | 159 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /career/ | 200 | page | yes | public-page | 99 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /case-studies/ | 200 | page | yes | public-page | 93 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /category/social-media-marketing/ | 200 | category | yes | archive-reachable | 233 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /chandigarh-sweets-packging-design/ | 200 | page | yes | public-page | 83 | linked from rendered public site (home, work) |
| /contact/ | 200 | page | yes | public-page | 105 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /fineart-packaging-design/ | 200 | page | yes | public-page | 84 | linked from rendered public site (home, work) |
| /google-meta-ads/ | 200 | page | yes | public-page | 157 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| / | 200 | page | yes | public-page | 293 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /how-to-choose-the-right-social-media-marketing-agency-in-noida/ | 200 | post | yes | public-page | 226 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /nasha-nawab-whisky-packging-design/ | 200 | page | yes | public-page | 82 | linked from rendered public site (home, work) |
| /packaging-design/ | 200 | page | yes | public-page | 159 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /portfolio-item/about-intraglobe/ | 200 | portfolio | yes | portfolio-item-reachable | 110 | linked from rendered public site (case-studies) |
| /privacy-policy/ | 200 | page | yes | public-page | 113 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /saldah-ad-whisky-packaging/ | 200 | page | no | orphan-not-linked | 83 | listed in page sitemap but no link on any rendered public page |
| /saldah-whisky-packging-design/ | 200 | page | yes | public-page | 83 | linked from rendered public site (home, work) |
| /seo/ | 200 | page | yes | public-page | 159 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /social-media-marketing/ | 200 | page | yes | public-page | 197 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /social-media-marketing-agency-in-noida-2/ | 200 | post | yes | public-page | 294 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /tag/social-media-marketing/ | 200 | post_tag | yes | archive-reachable | 277 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /tag/social-media-marketing-agency-in-noida/ | 200 | post_tag | yes | archive-reachable | 227 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /terms-of-service/ | 200 | page | no | orphan-not-linked | 132 | listed in page sitemap but no link on any rendered public page |
| /website-development/ | 200 | page | yes | public-page | 159 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |
| /whisky-packging-design/ | 200 | page | yes | public-page | 83 | linked from rendered public site (home, work) |
| /work/ | 200 | page | yes | public-page | 109 | linked from rendered public site (2026--09, 2026--09--25, 2026--12, 2026--12--12) |

### 1b. Sitemap URLs not snapshotted (classification summary)

| Classification | Count | Reason / evidence |
| --- | --- | --- |
| theme-demo | 55 | portfolio-item with Lorem ipsum placeholder copy (theme demo content); not linked from public site |
| theme-template | 22 | WordPress theme header/footer/popup template (cpt_sections); not a public page |
| orphan-archive | 11 | portfolio_category archive not linked from any rendered public page |
| orphan-portfolio-item | 2 | real-looking portfolio-item not linked from public site — owner to decide whether it is meant to be public |

<details><summary>theme-demo (55)</summary>

| URL | Sitemap | HTTP | Title | Lorem ipsum? |
| --- | --- | --- | --- | --- |
| /portfolio-item/doux-plaisir-3/ | portfolio | 200 | doux plaisir - ElivatrElivatr | yes |
| /portfolio-item/casa-mondo-2/ | portfolio | 200 | casa mondo - ElivatrElivatr | yes |
| /portfolio-item/aqua-vista-3/ | portfolio | 200 | aqua vista - ElivatrElivatr | yes |
| /portfolio-item/galaxy-forge-3/ | portfolio | 200 | galaxy forge - ElivatrElivatr | yes |
| /portfolio-item/ocean-mist-3/ | portfolio | 200 | ocean mist - ElivatrElivatr | yes |
| /portfolio-item/earth-bound-3/ | portfolio | 200 | earth bound - ElivatrElivatr | yes |
| /portfolio-item/bright-path-3/ | portfolio | 200 | bright path - ElivatrElivatr | yes |
| /portfolio-item/urban-blend-3/ | portfolio | 200 | urban blend - ElivatrElivatr | yes |
| /portfolio-item/cloud-scape-3/ | portfolio | 200 | cloud scape - ElivatrElivatr | yes |
| /portfolio-item/crystal-tech-3/ | portfolio | 200 | crystal tech - ElivatrElivatr | yes |
| /portfolio-item/angin-surga-2/ | portfolio | 200 | angin surga - ElivatrElivatr | yes |
| /portfolio-item/bakti-murni-2/ | portfolio | 200 | bakti murni - ElivatrElivatr | yes |
| /portfolio-item/yoru-hukari-2/ | portfolio | 200 | yoru hukari - ElivatrElivatr | yes |
| /portfolio-item/blue-horizon-2/ | portfolio | 200 | blue horizon - ElivatrElivatr | yes |
| /portfolio-item/budi-makmur-2/ | portfolio | 200 | budi makmur - ElivatrElivatr | yes |
| /portfolio-item/vida-colorida-2/ | portfolio | 200 | vida colorida - ElivatrElivatr | yes |
| /portfolio-item/sole-alegria-2/ | portfolio | 200 | sole alegría - ElivatrElivatr | yes |
| /portfolio-item/doux-plaisir-2-2/ | portfolio | 200 | doux plaisir - ElivatrElivatr | yes |
| /portfolio-item/casa-mondo-2-2/ | portfolio | 200 | casa mondo - ElivatrElivatr | yes |
| /portfolio-item/aqua-vista-2-2/ | portfolio | 200 | aqua vista - ElivatrElivatr | no |
| /portfolio-item/galaxy-forge-2-2/ | portfolio | 200 | galaxy forge - ElivatrElivatr | no |
| /portfolio-item/ocean-mist-2-2/ | portfolio | 200 | ocean mist - ElivatrElivatr | no |
| /portfolio-item/cloud-scape-2-2/ | portfolio | 200 | cloud scape - ElivatrElivatr | no |
| /portfolio-item/crystal-tech-2-2/ | portfolio | 200 | crystal tech - ElivatrElivatr | no |
| /portfolio-item/earth-bound-2-2/ | portfolio | 200 | earth bound - ElivatrElivatr | no |
| /portfolio-item/bright-path-2-2/ | portfolio | 200 | bright path - ElivatrElivatr | no |
| /portfolio-item/nova-wade-2/ | portfolio | 200 | nova wade - ElivatrElivatr | no |
| /portfolio-item/urban-blend-2-2/ | portfolio | 200 | urban blend - ElivatrElivatr | no |
| /portfolio-item/ocean-mist-2/ | portfolio | 200 | ocean mist - ElivatrElivatr | no |
| /portfolio-item/galaxy-forge-2/ | portfolio | 200 | galaxy forge - ElivatrElivatr | no |
| /portfolio-item/doux-plaisir-2/ | portfolio | 200 | doux plaisir - ElivatrElivatr | yes |
| /portfolio-item/sole-alegria/ | portfolio | 200 | sole alegría - ElivatrElivatr | yes |
| /portfolio-item/vida-colorida/ | portfolio | 200 | vida colorida - ElivatrElivatr | yes |
| /portfolio-item/budi-makmur/ | portfolio | 200 | budi makmur - ElivatrElivatr | yes |
| /portfolio-item/blue-horizon/ | portfolio | 200 | blue horizon - ElivatrElivatr | yes |
| /portfolio-item/yoru-hukari/ | portfolio | 200 | yoru hukari - ElivatrElivatr | yes |
| /portfolio-item/bakti-murni/ | portfolio | 200 | bakti murni - ElivatrElivatr | yes |
| /portfolio-item/angin-surga/ | portfolio | 200 | angin surga - ElivatrElivatr | yes |
| /portfolio-item/crystal-tech/ | portfolio | 200 | crystal tech - ElivatrElivatr | yes |
| /portfolio-item/cloud-scape/ | portfolio | 200 | cloud scape - ElivatrElivatr | yes |
| /portfolio-item/urban-blend/ | portfolio | 200 | urban blend - ElivatrElivatr | yes |
| /portfolio-item/bright-path/ | portfolio | 200 | bright path - ElivatrElivatr | yes |
| /portfolio-item/earth-bound/ | portfolio | 200 | earth bound - ElivatrElivatr | yes |
| /portfolio-item/ocean-mist/ | portfolio | 200 | ocean mist - ElivatrElivatr | yes |
| /portfolio-item/galaxy-forge/ | portfolio | 200 | galaxy forge - ElivatrElivatr | yes |
| /portfolio-item/aqua-vista/ | portfolio | 200 | aqua vista - ElivatrElivatr | yes |
| /portfolio-item/doux-plaisir/ | portfolio | 200 | doux plaisir - ElivatrElivatr | yes |
| /portfolio-item/casa-mondo/ | portfolio | 200 | Blog - ElivatrElivatr | yes |
| /portfolio-item/urban-blend-2/ | portfolio | 200 | urban-blend-2 - ElivatrElivatr | no |
| /portfolio-item/nova-wade/ | portfolio | 200 | nova-wade - ElivatrElivatr | no |
| /portfolio-item/bright-path-2/ | portfolio | 200 | bright path - ElivatrElivatr | no |
| /portfolio-item/earth-bound-2/ | portfolio | 200 | earth bound - ElivatrElivatr | no |
| /portfolio-item/crystal-tech-2/ | portfolio | 200 | crystal tech - ElivatrElivatr | no |
| /portfolio-item/cloud-scape-2/ | portfolio | 200 | cloud scape - ElivatrElivatr | no |
| /portfolio-item/aqua-vista-2/ | portfolio | 200 | aqua vista - ElivatrElivatr | no |

</details>

<details><summary>orphan-portfolio-item (2)</summary>

| URL | Sitemap | HTTP | Title | Lorem ipsum? |
| --- | --- | --- | --- | --- |
| /portfolio-item/brand-identity/ | portfolio | 200 | Brand Identity - ElivatrElivatr | no |
| /portfolio-item/brand-identity-2/ | portfolio | 200 | Brand Identity - ElivatrElivatr | no |

</details>

<details><summary>theme-template (22)</summary>

| URL | Sitemap | HTTP | Title | Lorem ipsum? |
| --- | --- | --- | --- | --- |
| /sections/popup-2/ | cpt_sections | 200 | Popup - Elivatr | no |
| /sections/off-canvas-2/ | cpt_sections | 200 | Off Canvas - Elivatr | no |
| /sections/post-titlebar-2/ | cpt_sections | 200 | Post Titlebar - Elivatr | no |
| /sections/footer-about-me-2/ | cpt_sections | 200 | Footer – about me - Elivatr | no |
| /sections/footer-large-company-name-2/ | cpt_sections | 200 | Footer – large company name - Elivatr | no |
| /sections/footer-alternate/ | cpt_sections | 200 | Footer – alternate - Elivatr | yes |
| /sections/full-screen-menu-2/ | cpt_sections | 200 | Full Screen Menu - Elivatr | no |
| /sections/header-without-bottom-border-2/ | cpt_sections | 200 | Header – without bottom border - Elivatr | no |
| /sections/footer-all-pages-2/ | cpt_sections | 200 | Footer – All Pages - Elivatr | yes |
| /sections/header-all-pages-2/ | cpt_sections | 200 | Header – All Pages - Elivatr | no |
| /sections/header-transparent-2/ | cpt_sections | 200 | Header - Transparent - Elivatr | no |
| /sections/full-screen-menu/ | cpt_sections | 200 | Full Screen Menu - Elivatr | no |
| /sections/header-transparent/ | cpt_sections | 200 | Header - Transparent - Elivatr | no |
| /sections/popup/ | cpt_sections | 200 | Popup - Elivatr | no |
| /sections/post-titlebar/ | cpt_sections | 200 | Post Titlebar - Elivatr | no |
| /sections/landing-header/ | cpt_sections | 200 | Landing-header - Elivatr | no |
| /sections/footer-about-me/ | cpt_sections | 200 | Footer – about me - Elivatr | no |
| /sections/footer-large-company-name/ | cpt_sections | 200 | Footer – large company name - Elivatr | no |
| /sections/off-canvas/ | cpt_sections | 200 | Off Canvas - Elivatr | no |
| /sections/footer-all-pages/ | cpt_sections | 200 | Footer – All Pages - Elivatr | no |
| /sections/header-without-bottom-border/ | cpt_sections | 200 | Header – without bottom border - Elivatr | no |
| /sections/header-all-pages/ | cpt_sections | 200 | Header – All Pages - Elivatr | no |

</details>

<details><summary>orphan-archive (11)</summary>

| URL | Sitemap | HTTP | Title | Lorem ipsum? |
| --- | --- | --- | --- | --- |
| /portfolio_category/brand-identity/ | portfolio_category | 200 | Brand Identity Archives - ElivatrElivatr | yes |
| /portfolio_category/branding/ | portfolio_category | 200 | branding Archives - ElivatrElivatr | yes |
| /portfolio_category/creative/ | portfolio_category | 200 | creative Archives - ElivatrElivatr | yes |
| /portfolio_category/design/ | portfolio_category | 200 | design Archives - ElivatrElivatr | yes |
| /portfolio_category/google-meta-ads/ | portfolio_category | 200 | Google/Meta Ads Archives - ElivatrElivatr | yes |
| /portfolio_category/branding-and-packaging-design/ | portfolio_category | 200 | Packaging Design Archives - ElivatrElivatr | yes |
| /portfolio_category/photography/ | portfolio_category | 200 | photography Archives - ElivatrElivatr | yes |
| /portfolio_category/seo/ | portfolio_category | 200 | SEO Archives - ElivatrElivatr | yes |
| /portfolio_category/social-media-marketing/ | portfolio_category | 200 | Social Media Marketing Archives - ElivatrElivatr | yes |
| /portfolio_category/website/ | portfolio_category | 200 | Website Development Archives - ElivatrElivatr | yes |
| /author/wordpress/ | author | 500 | wordpress, Author at ElivatrElivatr | no |

</details>

### 1c. Pagination / archive probes

| URL | HTTP | Note |
| --- | --- | --- |
| /blog/page/2/ | 200 | exists: Branding &amp; Marketing Blog \| Elivatr InsightsElivatr |
| /case-studies/page/2/ | 200 | exists: Branding &amp; Design Case Studies \| Elivatr NoidaElivatr |
| /work/page/2/ | 200 | exists: Creative Design &amp; Marketing Portfolio \| Elivatr Noida Delhi NCRElivatr |
| /category/social-media-marketing/page/2/ | 404 | no second page (not found) |
| (rendered pages) | 0 | no pagination links found in any rendered page (desktop+phone) |

## 2. Blocks by role

| Role | Blocks |
| --- | --- |
| link | 988 |
| meta | 940 |
| title | 939 |
| nav | 902 |
| image | 624 |
| footer | 406 |
| heading | 345 |
| icon | 136 |
| paragraph | 130 |
| attribution | 64 |
| background-image | 40 |
| testimonial | 38 |
| file-link | 36 |
| legal | 30 |
| stat | 25 |
| label | 24 |
| social-image | 24 |
| excerpt | 9 |
| button | 4 |
| embed | 1 |

By surface: both 4791, desktop 619, mobile 295. With hiddenState: 2732. Clones recorded (excluded from manifest): 2739 (duplicate-data-id 2509, clone-class 229, adjacent-sibling-twin 1).

| Page | Blocks |
| --- | --- |
| social-media-marketing-agency-in-noida-2 | 294 |
| home | 293 |
| author--thegauravpy | 278 |
| 2026--09 | 277 |
| 2026--09--25 | 277 |
| tag--social-media-marketing | 277 |
| category--social-media-marketing | 233 |
| author--elivatr | 228 |
| 2026--12 | 227 |
| 2026--12--12 | 227 |
| tag--social-media-marketing-agency-in-noida | 227 |
| how-to-choose-the-right-social-media-marketing-agency-in-noida | 226 |
| about | 217 |
| social-media-marketing | 197 |
| brand-identity | 159 |
| packaging-design | 159 |
| seo | 159 |
| website-development | 159 |
| google-meta-ads | 157 |
| terms-of-service | 132 |
| privacy-policy | 113 |
| portfolio-item--about-intraglobe | 110 |
| work | 109 |
| contact | 105 |
| career | 99 |
| case-studies | 93 |
| blog | 92 |
| fineart-packaging-design | 84 |
| blum-ice-cream | 83 |
| chandigarh-sweets-packging-design | 83 |
| saldah-ad-whisky-packaging | 83 |
| saldah-whisky-packging-design | 83 |
| whisky-packging-design | 83 |
| nasha-nawab-whisky-packging-design | 82 |

Text notes: `text` is DOM text with whitespace collapsed (a <br> becomes a space). Where CSS `text-transform` changes how it renders (e.g. testimonial names, blog dates), `textTransform` and `renderedText` are recorded on the block; the DOM casing in `text` is the source of truth.

## 3. Homepage Services panels vs Services dropdown

Re-verified at import time against the rendered page.

**Homepage panels (pinned stage, `home.servicesSequence`): 5**

| # | Panel title | Link target |
| --- | --- | --- |
| 01 | Brand Identity | /brand-identity/ |
| 02 | Packaging Design | /packaging-design/ |
| 03 | Social Media | /social-media-marketing/ |
| 04 | Website Development | /website-development/ |
| 05 | Advertising | /google-meta-ads/ |

**Header Services dropdown (hover-revealed, `navigation.services`): 6**

| # | Label | Link target |
| --- | --- | --- |
| 1 | Brand Identity | /brand-identity/ |
| 2 | Packaging Design | /packaging-design/ |
| 3 | Social Media Marketing | /social-media-marketing/ |
| 4 | Google/Meta ads | /google-meta-ads/ |
| 5 | Website Development | /website-development/ |
| 6 | SEO | /seo/ |

Mobile menu (off-canvas) lists 6 destinations: Brand Identity · Packaging Design · Social Media Marketing · Google/Meta ads · Website Development · SEO.

Findings: panel titles in order = [Brand Identity | Packaging Design | Social Media | Website Development | Advertising]; dropdown labels in order = [Brand Identity | Packaging Design | Social Media Marketing | Google/Meta ads | Website Development | SEO]. The counts (5 vs 6), titles and order differ and are kept as two independent collections. Panel 3 title "Social Media" links to the same route as dropdown "Social Media Marketing"; panel 5 "Advertising" links to the route labelled "Google/Meta ads" in the dropdown; the dropdown's SEO route has no panel; the dropdown order (Brand Identity, Packaging Design, Social Media Marketing, Google/Meta ads, Website Development, SEO) differs from the panel order (…Website Development before Advertising). Nothing was added, renamed or reordered to reconcile them.

## 4. Contact destinations

| Type | Value | Shown as | Pages | Flags |
| --- | --- | --- | --- | --- |
| booking | https://calendly.com/thegauravpy | Schedule a Call | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| tel-link | +18884567890 | +919310766684 | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| visible-phone | +919310766684 |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| email-link | info@loremips.com | hello@elivatr.com | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| visible-email | hello@elivatr.com |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| address | A83, First Floor, Sector 63, Noida 201301 |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| social | https://www.instagram.com/elivatr_/ |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| social | https://www.linkedin.com/company/elivatrs |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| social | https://www.facebook.com/elivatr |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| social | https://www.behance.net/elivatr |  | 2026--09, 2026--09--25, 2026--12, 2026--12--12, about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, category--social-media-marketing, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| visible-phone | +91 9310766684 |  | about, author--elivatr, author--thegauravpy, blog, blum-ice-cream, brand-identity, career, case-studies, chandigarh-sweets-packging-design, contact, fineart-packaging-design, google-meta-ads, home, how-to-choose-the-right-social-media-marketing-agency-in-noida, nasha-nawab-whisky-packging-design, packaging-design, portfolio-item--about-intraglobe, privacy-policy, saldah-ad-whisky-packaging, saldah-whisky-packging-design, seo, social-media-marketing, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida, terms-of-service, website-development, whisky-packging-design, work |  |
| visible-email | work@elivatr.com |  | author--elivatr, how-to-choose-the-right-social-media-marketing-agency-in-noida, tag--social-media-marketing-agency-in-noida |  |
| visible-phone | +91 93107 66684 |  | author--thegauravpy, social-media-marketing-agency-in-noida-2, tag--social-media-marketing |  |
| visible-email | hr@elivatr.com |  | career |  |
| visible-email | hello@livatr.com |  | contact |  |
| visible-phone | +91 9310 766 684 |  | contact |  |
| booking | https://calendly.com/thegauravpy | Schedule A Call | contact |  |
| social | #youtube | YouTube Ads | google-meta-ads |  |
| social | #youtube |  YouTube Ads | google-meta-ads |  |
| form-action | GET https://elivatr.com/ | swm-search-form | 2026--09, 2026--09--25, 2026--12, 2026--12--12, author--elivatr, author--thegauravpy, category--social-media-marketing, how-to-choose-the-right-social-media-marketing-agency-in-noida, social-media-marketing-agency-in-noida-2, tag--social-media-marketing, tag--social-media-marketing-agency-in-noida |  |
| form-action | POST https://elivatr.com/career/ | elementor-form | career |  |
| form-action | POST https://elivatr.com/contact/ | elementor-form | contact |  |
| whatsapp | https://wa.me/919310766684 | Click to Chat plugin variable ht_ctc_chat_var.number=919310766684 | home |  |

**Flags (suspicious / conflicting — report before release; recipient is never guessed):**

- conflict: 4 distinct visible email addresses: hello@elivatr.com, work@elivatr.com, hr@elivatr.com, hello@livatr.com
- conflict: mailto link info@loremips.com is not any visible email address (hello@elivatr.com, work@elivatr.com, hr@elivatr.com, hello@livatr.com)
- suspicious: mailto link info@loremips.com looks like theme placeholder data
- conflict: tel link +18884567890 (shown as "+919310766684") does not match any visible phone (919310766684)
- suspicious: tel link +18884567890 looks like theme placeholder data

## 5. Blog posts

| Slug | Title | Published | Modified | Author | Categories | Tags | Featured image | Inline images |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| how-to-choose-the-right-social-media-marketing-agency-in-noida | How to Choose the Right Social Media Marketing Agency in Noida | 2026-12-12T08:29:44 | 2026-12-12T11:26:04 | Elivatr | Social Media Marketing | Social Media Marketing Agency in Noida | wp:featuredmedia | 1 |
| social-media-marketing-agency-in-noida-2 | Social Media Marketing Agency in Noida | 2026-09-25T11:37:16 | 2026-09-25T11:59:36 | Elivatr Creative Agency | Social Media Marketing | Social Media Marketing | yoast og:image (featured media not exposed by REST) | 6 |

/blog/ listing shows 3 headings; pagination probes in 1c. Written to `content/import/posts.json`.

## 6. Assets

Downloaded 86 unique files (14.8 MB originals) → `content/source/assets-original/` (originals ≤15 MB) and optimised WebP/SVG derivatives in `public/media/source/`. Mapping: `content/source/assets.json`.

Originals over 15 MB (not committed): none.
External media not downloaded (embeds / third-party hosts): 4 — https://orbius.premiumthemes.in/wp-content/uploads/2024/03/about-author.jpg, https://secure.gravatar.com/avatar/77567b441995f9469772d141e540b6e6ffc4b40c3d96c287c312175c72ff4d62?s=500&d=mm&r=g, https://secure.gravatar.com/avatar/377dcf920fffca5bf7820f7f8c84b0afce60cdf3103fd55b5d99587849d60fcc?s=500&d=mm&r=g, https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d7004.607073680169!2d77.37039569357906!3d28.620663500000013!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x390ce52c176316cb%3A0x7cd908c370dce2af!2sElivatr%20%E2%80%93%20Branding%20Design%20%26%20Digital%20Marketing%20Agency%20in%20Noida%2C%20Delhi%20NCR!5e0!3m2!1sen!2sin!4v1749707588827!5m2!1sen!2sin.

## 7. Gaps

- Header/footer wordmark is a raster PNG on the source site (Elivatr-Logo-Black-1.png / -3.png); no SVG exists in the rendered page or uploads that we could find.
- 466 <img> blocks have no alt text in the source (kept as empty text; not invented). Work tiles have no visible titles or captions on /work/ and the home Our Work strip.
- Off-canvas (mobile menu) panel: opened by click at 390px and screenshotted (states/); its nested Services submenu was not expanded in the capture, so those items carry hiddenState css-hidden on mobile although they are the same six links as the desktop dropdown.
- Elementor carousels: home testimonials repeat the first four entries as slides 12-15 in the source DOM (authored, not Swiper clones); the 11 unique testimonials are mapped, order = DOM order of non-clone slides. Client logo marquee contains Swiper loop clones (recorded in clones.json).
- No video elements or file downloads (PDF) were found on any snapshotted page; the contact page embeds a Google Maps iframe (recorded as embed, not downloaded).
- The testimonials section on the home page uses a stock Unsplash photograph as its background image (robin-spielmann-591331-unsplash.jpg), imported as a source asset only; flag for design before reuse.

## 8. Needs owner

1. Contact: conflict: 4 distinct visible email addresses: hello@elivatr.com, work@elivatr.com, hr@elivatr.com, hello@livatr.com
2. Contact: conflict: mailto link info@loremips.com is not any visible email address (hello@elivatr.com, work@elivatr.com, hr@elivatr.com, hello@livatr.com)
3. Contact: suspicious: mailto link info@loremips.com looks like theme placeholder data
4. Contact: conflict: tel link +18884567890 (shown as "+919310766684") does not match any visible phone (919310766684)
5. Contact: suspicious: tel link +18884567890 looks like theme placeholder data
6. Contact page visible email "hello@livatr.com" (missing "e") differs from the footer "hello@elivatr.com"; the contact recipient is never guessed — supply the real recipient via env.
7. Footer/off-canvas phone and email text link to tel:+18884567890 and mailto:info@loremips.com (theme placeholder data). Visible text (+919310766684, hello@elivatr.com) is used instead; owner to confirm.
8. Phone is shown in four formats (+919310766684, +91 9310766684, +91 9310 766 684, +91 93107 66684) and WhatsApp click-to-chat uses 919310766684; confirm the canonical display format.
9. /terms-of-service/ is a real page in the sitemap but not linked anywhere on the public site: confirm whether it should be published and linked (currently NOT mapped to content/site).
10. /saldah-ad-whisky-packaging/ is a real project page in the sitemap but not linked from Work/home: confirm whether it should be public (mapped as work/saldah-ad-whisky-packaging.json with orphan:true).
11. /portfolio-item/brand-identity/ and /portfolio-item/brand-identity-2/ look like real (non-demo) portfolio items but are not linked: confirm.
12. Privacy policy contains WordPress default "Suggested text:" boilerplate verbatim; owner to supply the intended policy (we preserve the source as-is).
13. Footer legal line reads "Elivatr© 2022-2025, All Right Reserved" (preserved verbatim).
14. Case study "Read More" links to /portfolio-item/project1/, a 301 to /portfolio-item/about-intraglobe/; the new site keeps a one-hop redirect.
15. Second blog post: REST exposes no featured image (featured_media 7154 not retrievable); Yoast og:image used as featured image. Authors differ between posts ("Elivatr" vs "Elivatr Creative Agency").
16. Vector (SVG) wordmark not available; only PNG on source.

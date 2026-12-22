# Elivatr homepage "Services" scroll sequence — engineer spec

Source: live https://elivatr.com/ measured with Playwright (1440×900 and 390×844). Raw data: `services-samples-desktop.json` (40 scroll positions), `services-samples-phone.json` (20), `services-info-desktop.json` / `-phone.json`, `services-fastscroll-trace-*.json`.

## 1. What drives it
- WordPress + Elementor widget `mk_moving_services` (plugin `orbius-core`, `mk-widgets.min.js`) using **GSAP + ScrollTrigger + SplitText** (bundled `mk-gsap`, `mk-scroll-trigger`, `mk-splittext`). No Lenis (`window.Lenis` absent); native scroll, no wheel interception, no snapping. Header is Elementor sticky (fixed).
- Runs only when `window.innerWidth > 1024`. At ≤1024 (incl. 390px) the script takes a "mobile" branch that never starts, so ScrollTrigger lists zero triggers and the section is a plain static stack (see §7).
- DOM: `section.mk-moving-services` (900px = 100vh, pinned) → `.mk-moving-services-heading-holder > .mk-moving-services-heading` containing two `<span>Services</span>` + `.mk-moving-services-items` (5 × `.mk-moving-services-item-box` → `<a>` full-cover link + `<article>` with counter, h4 title, text).
- Triggers (desktop, 1440×900): pin `attScroll` start 1221 (section top = scrollY when its top hits viewport top), end 4731; panel x-tween start 1221 end 4821 (scrub: true, linear); word timeline start 1167 (`top 40%` of the outline span) end 4335, scrub 0.2.
- Code of the key tweens (as read from source): pin `end: 'bottom -=290%'`, x tween `end: 'bottom -=300%'`, x = `-sumOfPanelWidths + (innerWidth - 4*(itemsLeft/2))`. Total x travel measured: ≈4270px for 5×550 panels.

## 2. Stage and pin
| Item | Value |
| --- | --- |
| Stage | `section` 1360×900 (100vh, min-height 100vh), white, flex-centred |
| Pin start | scrollY 1221 (stage top meets viewport top; the fixed 100px header overlays the top of it) |
| Pin end | scrollY 4731 |
| **Pinned scroll distance** | **3510px = 3.9 × viewport height (900)** (spacer padding-bottom 3510px, spacer height 4410) |
| Distance vs panel track | track = 5×550 + 4×15 gaps = 2810px; x travel 4270px (travel includes entering from 1480px off-right and leaving). Scroll 3600 / x 4270 ⇒ panels move **1.186 px per scroll px** |
| After release | x tween keeps running 90px more (to 4821), so the stage scrolls away while the panels drift left a further ~107px. Last panel's right edge is still ~142px inside the viewport at pin end (not fully cleared) |

Re-derive for the rebuild: scroll length = `(travel / 1.186)` where travel = trackWidth + entry offset − exit offset. Use 3.9×vh as the desktop baseline, not a hard-code.

## 3. Panels (desktop 1440×900)
- Panel box (`item-box`): **550px** wide, 15px gap (first has 0 margin-left; others margin-left 15). Pitch 565px. `items` container starts at `left = 99.9984vw + ~0` (so first panel's left edge is at the viewport right edge) and is `top:10%; height:80%` of the stage (90px → 810px), `display:flex; align-items` per class.
- Inner `article` (`#f2f2f2`, padding 20px; 10/10/10/2 variant also in Elementor overrides) fills the box; heights follow copy: 287.6, 263.6, 263.6, 239.6, 263.6 px.
- Vertical placement (stage y, stage height 900): panel 1 (class `item-end`) top 432.6 (48.1%), bottom 720; panel 2 (`item-middle`, centred) top 318.4 (35.4%), bottom 582; panels 3, 4, 5 (`item-end`) tops 456.6 (50.7%), 480.6 (53.4%), 456.6 (50.7%), all bottoms at 720 (= 80% of the stage, i.e. 90px bottom margin). So: end-aligned to a 720px baseline except #2 which is centred on y=450. Only the panel's top varies, because of text height.
- Scale: not a pure position function. A rAF loop reads the first panel's per-frame x delta, `scale = 1 − clamp(round(1.75·|Δx|)/100, 0, 1)/2`, applied with `gsap.to(boxes,{scale})` (default 0.5s, power1.out). **All panels scale together from their centre, between 1.0 (stopped) and 0.5 (very fast).** Measured: ≈0.96 at 375 px/s wheel, ≈0.92 at ~500–1000 px/s, min 0.895 at ~7500 px/s in headless (rAF-limited), 1.0 at rest. It eases back to 1 within ~0.5s after stopping. This is the "apparent size changes" effect; it is velocity-driven and so reverses and recovers automatically.
- Visible simultaneously: at the 50% frame, #2 (partly clipped at left, x −4), #3 full, #4 clipped on the right (3 panels visible of 5). Typically 2–3 at once; content is cut by the viewport edge, not by a mask.
- Panel z-order: above the word (`items` z-index 2). Titles Geologica 45px/600 `#1e1e1e` (24px mobile); body Space Grotesk 16/24 `#1e1e1e`; counter Space Grotesk 17px.
- Panel x at scrollY (panel 1 left edge, px): 1100→1495, 1295→1407, 2074→483, 3049→−673, 4023→−1828, 4705→−2637. Linear: `x1 = 1495 − 1.1836·(scrollY − 1197)` for scrollY ≥ 1221; before 1221 it is static at 1495 (while the stage scrolls normally).

## 4. The huge word and mask
- "Services" in Space Grotesk 400, `font-size: 20vw` = **288px**; rendered width **1175.9px = 81.7% of 1440**, height 288px, centred (left 132px). Vertically centred in the stage (cap area y≈340–560 when static).
- Two stacked spans: span 1 (z-index 2) is the **solid black fill** (`#000`) with `clip-path`; span 2 is the **outline** (fill `#fff`, `-webkit-text-stroke: 1px #000`). Both are the same text; the heading is not a single accessible heading (two spans + `.mk-moving-services-heading-mobile` hidden at >1024).
- Letter cascade: span 2 is split into chars; each char i gets `translateY(100·i px)` at the start (diagonal cascade from top-left to bottom-right, `frames/services-desktop-01-entry.png`) rising to 0 (timeline 0–1 units). At the end they go to `translateY(−100·i − 550px)` (they rise out of the top).
- Timeline units (total 10 over scroll 1167→4335 = 3168px ⇒ 316.8px/unit): 
  - 0–1 (1167→1484): letters rise from the diagonal into the baseline row;
  - 1–4 (1484→2434): fill clip `inset(0 0 0 100%) → inset(0 0 0 0)`: black fill reveals right-to-left (boundary x moves from word's right edge to its left edge);
  - 4–9 (2434→4018): `inset(0 0 0 0) → inset(0 100% 0 0)`: fill is trimmed from its right edge, boundary moves right-to-left again, so black remains only on the left and then disappears;
  - 9–10 (4018→4335): letters shoot up out of frame.
  The result: a black solid band (between two moving vertical boundaries) travels right→left across the word in the same direction as the panels, and the letters outside it are fine outlines. There is no red/lime in the original; these are additions of the brief.
- Mask boundary sample (left inset %): scrollY 1490→99.3, 1685→78.8, 1977→48.1, 2367→7.1, then right inset 2464→1.9, 2951→32.6, 3438→63.4, 3926→94.2, 4023→100. Scrub 0.2 gives a slight lag.

## 5. Frame table (desktop, scrub-settled)
| Progress | scrollY | Notes | Frame |
| --- | --- | --- | --- |
| before | 1000 | stage not yet pinned | `frames/services-desktop-00-pre-entry.png` |
| entry (0%) | 1221 | letters diagonal outline, no panel visible (#1 at 1495, just off-right) | `…-01-entry.png` |
| 25% | 2098 | fill revealing in the right half, #1 left half, #2 over centre | `…-02-25pct.png` |
| 50% | 2976 | 3 panels visible, fill band sits left/centre | `…-03-50pct.png` |
| 75% | 3853 | band trimmed, panels 4–5 near centre | `…-04-75pct.png` |
| exit (100%) | 4731 | word almost outline-only/letters leaving, #5 at left, pin ends | `…-05-exit.png` |
| after | 5100 | stage scrolling away | `…-06-post-exit.png` |

Phone frames: `frames/services-phone-00-pre.png … 05-end.png`.

## 6. Reverse
Everything is scrubbed (`scrub: true` / 0.2), so scrolling up reverses precisely with no state; the box scale also follows velocity (shrinks on fast reverse). No snap, no auto-play.

## 7. Phone / ≤1024px (390×844)
- Static list: `.mk-moving-services-heading-mobile` "Services" at 48px (55px at ≤1024 earlier rule; margin 60px 0 60px −80px on ≤767, so the word sits left-bleeding) above 5 stacked panels; width 353px (17px side margin), gap 20px, heights 338.8, 314.8, 338.8, 290.8, 290.8; padding 40px; title 24px; no transform, no pin, no ScrollTrigger (confirmed: 0 triggers, all transforms `none`). Section height 1782px. The intended mobile code (pin + staggered yPercent rise) throws and never runs, so there is no motion on phones in the original; the spec's request for shorter sticky stage/vertically passing panels is a redesign choice. No horizontal overflow (scrollWidth 390).

## 8. Quirks to know
- Scale is derived from scroll *velocity* via an unbounded rAF loop (never cancelled).
- The panel tween ends 90px after the pin ends; the last panel is not fully cleared at release.
- Outline copy is aria-visible duplicate text (two spans); rebuild with one heading + aria-hidden copy.
- Header overlays the pinned stage; panel and word are vertically centred relative to the 900px stage, not to the space below the header.
- Entry transitions happen in the 54px before pin start (word timeline starts at 1167).
- Colours: panel `#f2f2f2`, text `#1e1e1e`, word fill `#000`, outline `#000` 1px on white, page `#fff`.

## 9. Services content (order) with homepage link targets
01 Brand Identity (/brand-identity/): "We create brand identity systems that help businesses build a clear and consistent market presence. Our process includes brand strategy, positioning, logo design, visual identity, typography, color systems, and brand guidelines to ensure your brand communicates professionally across all platforms and customer touchpoints."
02 Packaging Design (/packaging-design/): "We design product packaging that improves shelf visibility and supports purchase decisions. Our packaging design services include label design, monocarton design, product packaging systems, and print-ready artwork created to meet retail, e-commerce, and manufacturing requirements."
03 Social Media (/social-media-marketing/): "We manage social media to help businesses build consistent brand presence and customer engagement. Services include marketing strategy, content strategy, content creation, high-end AI creative visuals, audience targeting, and performance tracking to generate leads and improve brand visibility across platforms."
04 Website Development (/website-development/): "We design and develop websites with professional design and UI/UX focused on conversion-focused user journeys. Services include custom development, Shopify stores, mobile optimization, landing pages, and layouts built to enhance the user experience."
05 Advertising (/google-meta-ads/): "We plan and manage paid ad campaigns built for measurable ROI and targeted reach. Services include Meta and Google ads, audience research, and conversion tracking, driving brand awareness and engagement for D2C brands and local service businesses across Delhi NCR."

Header dropdown (6): Brand Identity, Packaging Design, Social Media Marketing, Google/Meta ads, Website Development, SEO. **5 panels vs 6 dropdown items.**

## 10. Files
- Videos (`video/`): `services-desktop-slow.webm`, `-up.webm`, `-fast.webm`, `services-phone-slow.webm`, `-up.webm`, `-fast.webm`.
- Frames: `frames/services-desktop-00…06*.png`, `frames/services-phone-00…05*.png`, plus nav frames (see navigation.md).
- Data: `services-samples-desktop.json`, `services-samples-phone.json`, `services-info-desktop.json`, `services-info-phone.json`, `services-fastscroll-trace-desktop.json`, `services-fastscroll-trace-phone.json`.
- Scripts: /private/tmp/claude-501/s/322257253688/scratchpad/research/

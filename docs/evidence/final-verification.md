# Public-site verification (Task 13a) — evidence index

Build under test: production build (`next build` + `next start`), isolated database `elivatr_test_int`, mail sink `test-sink@example.test`.
Content comparison: [`content-verification.md`](content-verification.md) (+ `.json` with every block). Commands: `npm run verify:content -- --base http://localhost:3100`.

## Test runs (final build)

| Suite | Result |
| --- | --- |
| `npm run lint` | 0 errors, 9 pre-existing warnings |
| `npx tsc --noEmit` | clean |
| `npx vitest run` | 70 / 70 |
| `npm run build` | ok |
| Full Playwright e2e, run 1 | **123 / 123 passed** (4.1 min, 3 workers) |
| Full Playwright e2e, run 2 | **123 / 123 passed** (2.8 min, 3 workers) |
| `npm run verify:content` | **PASS** — 0 missing, 0 unexplained added, 0 unexplained link/media/head/redirect differences |

`tests/e2e/matrix.spec.ts` (19 tests) covers, on all 30 public routes: widths 360 / 390 / 768 / 1024 / 1366 / 1920 (no horizontal overflow, header usable,
no overlapping headings), short viewport 1366×600, reduced motion, no-JS, 200 % zoom (683 CSS px × DPR 2, every route + menu operable), touch (tap opens menu,
background inert, links by tap), keyboard-only traversal (home, a service page, contact: visible focus indicator, on screen, no trap), console cleanliness
(no errors / hydration warnings / page errors at 1366 and 390), no broken images, CLS.

## Cumulative layout shift (PerformanceObserver `layout-shift`, scrolled end to end with wheel/steps)

| Route | Desktop 1366 | Phone 390 |
| --- | ---: | ---: |
| `/` | **0** (was **1.55–1.80** before the fix) | 0 |
| `/work/` | 0 | 0 |
| article `/how-to-choose-…-noida/` | 0 | 0 |
| `/contact/` | 0 | 0 |

Cause of the desktop home shift: the Services stage was pinned by ScrollTrigger (`position: fixed` swap). When a frame scrolled past the pin start the stage jumped
back by the overshoot (up to 68 px), which Chrome reports as a layout shift (`DIV.svc__stage 0→68`, value 0.92 on pin, 0.64–0.89 on release).
Fix: the desktop pin is now CSS `position: sticky` inside a spacer (`.pin-spacer.svc__pin`) that `ServicesStage` sizes (stage height + scroll length); ScrollTrigger only scrubs
the timeline. Scroll length (1.19 px of scroll per px of travel), timeline and visuals are unchanged; the compositor pins, so there is no catch-up jump.

## Screenshots and recordings

* `docs/evidence/final/<route>-{390,1366}.png` — 30 routes × 2 widths, full page (reduced-motion render so pinned/tweened sections show all content). Viewed: home, work, about, contact, an article, an archive card, brand-identity.
* `docs/evidence/services/final/` — re-recorded on the final build: `desktop-slow-down.webm`, `desktop-up.webm`, `desktop-fast.webm`, `phone-slow.webm`; frames at 0 / 25 / 50 / 75 / 100 % in `frames/`.
* Earlier (pre-fix) recordings remain in `docs/evidence/services/` for comparison.

### Services vs. reference (`docs/reference/frames/services-*.png`)

* Layout, type, outline→solid sweep, red edge, lime focus tab, panel tint and card styling match the reference frames; panels travel right→left under the word and the last card clears the viewport before the pin releases (asserted in `services.spec.ts`).
* Pacing: same travel constant as the reference trace (1.19 px of travel per scrolled px). The 0/25/50/75/100 % stills are sampled over the pinned range, whereas the reference stills were taken at hand-picked scroll offsets around entry/exit, so the same percentage lands about half a panel apart (e.g. at 50 % the live reference shows panel 02 entering from the left edge while ours has it just off-screen). No pacing constant differs; the pin itself is now compositor-driven, so the stage no longer catches up by a frame at the pin boundary on fast flicks (that catch-up was the layout shift above).
* Fast down/up flicks: scale-by-velocity (down to 0.9) and settle to 1 at rest are asserted (`apparent size follows scroll velocity…`), and the card transforms are cleared when the matchMedia scope reverts.

## Environment notes

* **Machine sleep** (not an app bug): two earlier full runs showed tests "taking" ~15 min each at the same instant and failing; the wall clock jumped while Playwright's monotonic timers did not (macOS idle sleep during unattended background runs). With `caffeinate` held, runs finish in 3–4 minutes and are green. If a run shows several unrelated failures with identical ~15 min durations, suspect sleep.
* **A `next dev` process (port 3000) in the same working directory rewrites `.next/`** while production builds are served from it; that produced intermittent `500 TypeError: a[d] is not a function` on `/` for `next start` runs. Verification builds can be isolated with `NEXT_DIST_DIR=.next-verify` (new, in `next.config.ts`); the Playwright config still uses `.next` and was green.
* Forms "too-fast submit" no longer depends on machine speed: the test server widens the minimum-fill window (`FORM_MIN_FILL_MS=7000`) and the test fills + submits inside a single page task.

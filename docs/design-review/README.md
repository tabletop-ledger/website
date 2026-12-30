# Website design review

December 30, 2026. This pass is a refinement of Ledger's existing forest-green and cream brand, not a new visual identity or a replacement of the marketing pages. The core product (the actual journal screenshots) should have the strongest visual presence.

## Findings and changes

| Area | Before | Change and reason |
|---|---|---|
| Hero typography | Serif, italic rust emphasis, uppercase tracked kicker, bold lead, body and tiny action sublabel competed; a hard line break produced an awkward three-line heading at 1440px. | One serif headline treatment, system sans for all supporting text, a functional "Board game journal" label, shared responsive type scale, natural line wrapping. Existing H1 wording retained. |
| Calls to action | Hero buttons measured 61.9px and 48px desktop, 54.2px and 46px at 390px. Primary had a second line, shadow and hover movement. | One 48px minimum control height, one radius and weight, equal-height action pairs, single-line labels and flat filled/outlined hierarchy. Both desktop and 390px hero controls measure 48px. App Store label, URL and attribution hook remain accessible. |
| Contrast and landscape | Copy crossed differently colored hills and foliage; outlined button border was 2.08:1 on cream. Several tree trunks were visually reversed. | Put the landscape in a dedicated normal-flow divider beneath all content; replace raster with a small authored SVG with same-fill trunks/canopies. Darken secondary copy and outlines; maintain the original forest/cream identity. Default body copy gains 5.54:1 → 7.61:1 on cream; outline gains 2.08:1 → 3.81:1. |
| Phone previews | Rotations, overlap, opacity and a promotional card obscured genuine app content; the simulator screenshots omit the device cutout. | Intact upright phone screens with a subtle stagger and no overlap, plus a CSS Dynamic Island in the decorative hardware frame. Captions identify demo data; original JPEGs and alt text remain unchanged. |
| Feature and sample sections | Repeated colored icon tiles, rounded boxes, slogans and an accent stripe/italic note competed with the content. | Quiet rules and headings organize the features; all relevant copy and navigation remain. Sample note uses a plain inset and meaningful label. Remove redundant slogans and non-sequential guide numbers. |
| Consent and guide pages | Small dense consent controls and inconsistent sizes; guides used oversized titles, uppercase numbered labels, cards and assorted corner radii. | Equal-height consent choices, a readable disclosure with no behavior changes, simplified headings and categories, matching gutters, button sizes and device frames. Body links are visibly underlined, including focus-visible states. |

### Inspiration

[Gökhan Kurt: How to unslop your UI, part 1](https://x.com/gkurttech/status/2136014514784989589). X's direct video was inaccessible to the research tool. The linked video's ideas were reviewed via [JP Caparas's walkthrough](https://news.sulat.com/2026/12/26/unslop-your-ui/) and [Una's checklist derived from the series](https://gist.github.com/una/0d38779ee4957903d0f20098c2126cd2), rather than claiming to have watched the original video. Relevant principles: remove decoration that adds no information, avoid repeated helper text and arbitrary badge/number hierarchies, use one dominant action, keep layout stable, and preserve meaningful facts. The existing cream/serif palette is intentional: it matches the real iOS UI rather than applying a generic template. The product imagery and privacy consent disclosure were deliberately retained.

## Before and after

Screens captured from the actual base and changed builds using Chromium, identical viewport and fixture data, local preview only (no production analytics). Images below are not generated mockups.

### 1. Desktop hero (1440 × 900, consent declined)

Before | After
--- | ---
![Before hero](before/desktop.jpg) | ![After hero](after/desktop.jpg)

The two app screenshots show more readable content; the landscape never crosses text.

### 2. Mobile hero (390 × 844, consent declined)

Before | After
--- | ---
![Before mobile hero](before/mobile.jpg) | ![After mobile hero](after/mobile.jpg)

More compact headline and uniform actions; readable supporting text and no horizontal scrolling.

### 3. Feature section

Before | After
--- | ---
![Before features](before/desktop-features.jpg) | ![After features](after/desktop-features.jpg)

All four feature descriptions and links stay, but decorative nested cards are gone.

### 4. Sample recap

Before | After
--- | ---
![Before sample](before/desktop-sample.jpg) | ![After sample](after/desktop-sample.jpg)

Real screenshot and scores retained, calm typography and less redundant decoration.

### 5. Guide layout

Before | After
--- | ---
![Before guide](before/guide.jpg) | ![After guide](after/guide.jpg)

The journal guide uses the same system as the homepage. All guide content and links remain.

### 6. Analytics consent

Before | After
--- | ---
![Before consent](before/mobile-consent.jpg) | ![After consent](after/mobile-consent.jpg)

Desktop consent:

Before | After
--- | ---
![Before desktop consent](before/desktop-consent.jpg) | ![After desktop consent](after/desktop-consent.jpg)

Both options retain identical target heights and equal space. The purpose, opt-out, link to privacy, and no-session-replay disclosure remain.

## Verification

- Compared generated HTML before and after for all eight indexable pages and the 404 page: the complete head (canonical URLs, descriptions, social metadata, robots directives, JSON-LD) is byte-for-byte unchanged. Every page's href inventory is identical, as are the sitemap, robots.txt and analytics bundle. The eight URL paths, guide body, FAQ schema/content, actual app screenshots, App Store destination, analytics consent behavior and catalog API are retained.
- Shared-control browser regression checks cover 320, 390, 768, 1024 and 1440 CSS pixels: no page overflow, equal heights across hero/consent action pairs, contrast ≥4.5:1 for key text and ≥3:1 for secondary control outline; landscape below text; both device frames visible and nonoverlapping. Existing browser coverage verifies consent, click attribution, withdrawal, navigation, vitals and error reporting with network fixtures.
- Unit, type, lint and formatting checks passed. Chromium browser checks across all pages are representative of responsive layout; this is not a full screen-reader, real-device Safari or WCAG conformance audit. In-app contrast within the screenshots is unmodified and belongs to the subsequent iOS design review.

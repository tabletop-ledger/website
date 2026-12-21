# Tabletop Ledger website

Public marketing website for [Tabletop Ledger](https://apps.apple.com/us/app/tabletop-ledger/id6834838071), a local-first board game journal for iPhone and iPad. Static HTML; no database or server runtime required.

## Development

Node.js 22+, then:

```sh
npm ci
npm run build
npm test
npm run preview
```

The static files are in `dist/`, preview is at http://localhost:4174. Vercel uses `npm run build` (output `dist`, clean URLs). The canonical production domain is https://tabletopledger.com.

Browser smoke test: `node tests/browser.mjs` (set CHROME_PATH to a Chromium executable on non-macOS). It serves the production build through intercepted Playwright routes and intercepts PostHog requests, so tests never send actual events. The test checks consent/withdrawal, outbound CTA, attribution across navigation, mobile/desktop overflow, and all static pages.

## Pages and search

- Home, journal, play tracker, score tracker, shared game nights, and a factual Board Game Stats comparison.
- Individual page titles and descriptions, canonical links, HTML navigation, sitemap, robots, accessible and responsive screenshots.
- Visible homepage FAQ with matching FAQPage structured data, SoftwareApplication and organization metadata. No claims of ranking, reviews, or future features.
- Keep comparisons current. U.S. listing and source features verified December 21, 2026; original official product pages linked from the comparison.
- Source of feature claims: current U.S. App Store listing, app repository product overview, session-sharing documentation, and app privacy policy. App screenshots and icon are taken from the publicly published 1.0.1 listing. Forest artwork is the app's own LaunchForest image asset. Screenshots use fictional demonstration records; do not replace them with real player journals.
- App privacy policy remains at https://tabletop-ledger.github.io/tabletop-ledger/privacy/; this website's separate privacy page describes its own optional analytics.

## Analytics and attribution

The public PostHog project ingestion token is embedded at build time; optionally override `POSTHOG_PROJECT_TOKEN`. Do **not** put personal PostHog API keys or admin secrets into the website. The SDK is imported only after the visitor opts in; it starts only on tabletopledger.com (including www), not previews or local development. Analytics is optional, with a visible decline and persistent choice, and a footer link to change that choice. No replay, auto-capture, person profiles or real identity. Site session storage contains a random per-tab pseudonym and narrow initial-attribution categories only after consent. GeoIP enrichment is disabled. Website and app identity are not joined.

Events:

| Event | Meaning |
| --- | --- |
| `website_page_view` | A consented visit to one of the website pages |
| `website_app_store_click` | A consented click on an outbound App Store CTA |

Both contain `site` (tabletopledger.com), `page_path`, `landing_path`, `source`, `medium`, `campaign` and `referrer_host`. CTA clicks additionally contain `cta_position`. A narrow allowlist in `src/attribution.mjs` handles recognized channels and intentional campaign names; unknown values become bounded categories, not free text. Add new legitimate campaign names explicitly before publishing links. Example:

```
https://tabletopledger.com/board-game-journal?utm_source=reddit&utm_medium=social&utm_campaign=ledger-community-launch
```

No raw URL query, path from an arbitrary referrer, or custom identifiers are forwarded. A `before_send` allowlist discards unexpected events and properties. Event capture is separate from Apple aggregate download reporting, and anonymous per-tab activity is not person-level or cross-device attribution.

The default outbound link uses the dedicated App Store Connect campaign `Ledger Website`. Override with `APP_STORE_CAMPAIGN_URL` only if the replacement is a valid Apple link for this app. Outbound clicks are **not installs**. Apple reports aggregate installs for the campaign subject to its privacy thresholds/delay. Never join those aggregates to individual website visits.

Recommended dashboard metrics: consented website pageviews by landing path; recognized traffic source/medium; unique visit IDs by source; distinct visits clicking through to the App Store (and rates); separate Apple campaign installs if available.

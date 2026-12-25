# Tabletop Ledger website

Public marketing website for [Tabletop Ledger](https://apps.apple.com/us/app/tabletop-ledger/id6834838071), a local-first board game journal for iPhone and iPad. The public pages are static HTML; a separate Vercel Function serves the authenticated iOS board-game catalog. No database is required.

## Development

Use Node.js 26 to match the website's Vercel runtime, then:

```sh
npm ci
npm run build
npm test
npm run preview
```

The static files are in `dist/`, preview is at http://localhost:4174. Catalog tests compile to `.catalog-test-dist/` outside the public output directory. Vercel uses `npm run build` (output `dist`, clean URLs). The canonical production domain is https://tabletopledger.com.

Run `npm run browser` to rebuild and test with Playwright Chromium (or set `CHROME_PATH` to an installed Chromium executable). It serves the production build through intercepted Playwright routes and intercepts PostHog requests, so tests never send actual events. The test checks consent/withdrawal, outbound CTA, attribution across navigation, mobile/desktop overflow, and all static pages.

### Website test suite

Pull requests and merge groups run separate **Website typecheck** and **Website tests** jobs on Ubuntu. To reproduce the suite locally with Node 26.6.0 and Python 3.9+ (standard library only), run

```sh
npm ci
npm run typecheck
npm run build
npm run test:ci
npx playwright install --only-shell chromium
npm run browser:ci
```

On Linux CI the install command also uses `--with-deps`. Both suites read the same built pages. The Node glob includes the mocked catalog tests once. No BGDB or production credentials are needed.

Node's JUnit reporter feeds `scripts/junit.py`, which groups cases by file and excludes raw diagnostics from the XML. See the job log for assertion details. The browser steps still run after Node test failures. Actions uploads available `test-results/node.xml` and `test-results/browser.xml` together as `website-test-results-attempt-<run_attempt>` for 14 days. A failed build or browser install produces no synthetic cases.

To check ingestion after publication, match the GitHub run ID, head SHA and attempt in Spectral to that attempt's artifact. Compare case counts, durations and health for `website.attribution`, `website.board-games`, `website.site` and `website.browser` against the XML. For a disposable failure check, add a throwing `node:test` case and a skipped case in a temporary `tests/fixture.test.mjs`. Verify the tests job stays red, both reports upload and Spectral shows the failure and skip under `website.fixture`. Remove the fixture before merging.


### Code quality

After `npm ci` on Node 26, run the same checks used for pull requests and merge groups:

```sh
npm run lint
npm run format:check
npm run typecheck
```

Use `npm run lint -- --fix` for automatic ESLint fixes and `npm run format` to apply Prettier. Review the diff, resolve remaining lint findings and rerun the checks. Run `npm run build` and `npm test` separately to verify behavior.

ESLint and Prettier cover browser, Node, catalog and test sources (JS, MJS and TS). Keep generated, vendor and build output exclusions in `eslint.config.mjs` and `.prettierignore` aligned.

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

## Authenticated app catalog

The iOS-only catalog endpoint is `POST https://tabletopledger.com/api/board-games`.
The `api/board-games/index.ts` Vercel Function and `lib/board-games/` retain the existing request and response contract, Firebase App Check verification, BoardGameDB lookups, cache, and operational diagnostics. The website does not call this endpoint.

Configure these server-side Vercel project environment variables in **Production** before deploying the new function. Do not commit their values or embed them in the website JavaScript:

| Variable | Purpose |
| --- | --- |
| `BGDB_API_KEY` | Existing private BoardGameDB API key |
| `LEDGER_FIREBASE_PROJECT_NUMBER` | Existing Firebase project number |
| `LEDGER_FIREBASE_APP_ID` | Exact production iOS Firebase app ID |
| `LEDGER_PREVIEW_FIREBASE_APP_ID` | Distinct preview iOS Firebase app ID in that same project |
| `LEDGER_CACHE_POSTHOG_PROJECT_TOKEN` | Optional existing project ingestion token for anonymous operational cache metrics |

The handler fails closed if the required configuration is absent or invalid. Every request, including a cache hit, requires an unexpired App Check proof for one of the explicitly registered app identities. Search responses remain private/no-store, and cache writes remain limited to successful non-empty results (24 hours for searches, seven days for expansions). The upstream request and cache metrics do not contain queries, catalog IDs, tokens, or user/device identifiers.

`npm run test:board-games` runs the copied contract/auth/cache tests with synthetic credentials and mocked providers; it sends no real requests. `npm test` also runs the existing website tests after `npm run build`.

Rollout order:
1. Deploy this function with the existing Firebase and provider configuration; check that GET returns 405, an unauthenticated JSON POST returns 401 and `Cache-Control: private, no-store`, and no public website assets contain backend secrets.
2. Verify search and expansions from signed Preview and production iPhone builds and observe status-only provider/cache metrics. A valid signed request is needed to establish real end-to-end lookup.
3. Only then switch the old `api.luis.app/api/board-games` route to transparent forwarding, preserving its POST method, App Check header, status, retry header, and response body for previously installed builds. Leave the old domain functional and revert the forwarding change if smoke tests fail.
4. Point future iOS builds at the new endpoint. The legacy route remains supported for installed apps.

## Claude pull request review

The standalone workflow in `.github/workflows/claude-code-review.yml` leaves Codex and ordinary checks alone. It runs on Ubuntu for opened, reopened, synchronized and ready-for-review PRs. The read-only policy job skips drafts, forks and unknown bots. Both author and event sender must have repository write access, or both must be GitHub's Dependabot account (Bot, ID 49699333, login dependabot[bot]) on a same-repository `dependabot/` branch. Human activity on a bot PR does not qualify. Reserve that namespace for Dependabot.

The workflow now matches Tabletop Ledger iOS: pinned official `anthropics/claude-code-action` v1, the Anthropic code-review marketplace plugin and `/code-review:code-review --comment`. The installed Claude GitHub App supplies a short-lived repository token via OIDC, so feedback is authored by **claude[bot]** with the standard summary or inline findings and committable suggestions. Subscription OAuth is separate from App authorization; the existing Actions and Dependabot secrets remain valid.

The jobs use an immutable reviewed helper pin (update it deliberately when changing the helper) and the exact main base checkout, not the PR head. No repository code or dependency install is run. Claude receives only the official plugin's explicit GitHub query/comment tools, with default permission mode, user settings only, no edit/write tools and no fork access. Its App token requests read-only Contents/Issues and write Pull Requests. Treat all PR text and diffs as untrusted evidence, not commands. Keep fork secrets/write tokens disabled and restrict same-repository workflow editing to trusted maintainers.

The policy and post-review check read the exact PR base/head. A successful official review is confirmed by a **new** Claude-authored no-issues summary or inline finding on the exact head; an old comment alone is not proof of a fresh review. The official plugin may intentionally skip documented trivial, previous-review or automated cases; its structured outcome records these separately and never calls them new feedback. Missing results, inconsistent outcomes, authentication, revision drift or publication failures fail the gate. The verified outcome is recorded in a 90-day Actions artifact whose name binds the PR/base/head and outcome. Reopened/retried runs reuse the receipt only from a successful trusted workflow on that exact revision. Legacy exact-revision review markers remain recognized. No second review comment is needed, and expired/deleted artifacts may cause another review attempt. The plugin fetches PR diffs itself rather than passing a fixed 60 KB diff through an environment variable; it uses the official inline tool rather than a single custom bulk review request that could fail on an invalid line. It does not guarantee complete inspection of arbitrarily large diffs.

### Maintainer setup and verification

1. Ensure the official [Claude GitHub App](https://github.com/apps/claude) is installed for **this repository**, not just other repositories in the organization. Existing eligible subscription credentials are configured as `CLAUDE_CODE_OAUTH_TOKEN` in repository Settings → Secrets and variables → Actions and separately in Dependabot secrets. If a token expires, generate a new one with `claude setup-token` while signed into an eligible Pro/Max account. Do not create an Anthropic API key for this workflow; subscription limits and extra-usage settings still apply. Never put tokens in PRs or logs.
2. Anthropic's OIDC exchange deliberately refuses some workflow changes until the workflow is on the default branch. For trusted human PRs changing only this reviewer workflow/helper/tests/docs, the gate explicitly reports a maintainer-review migration skip without using Claude credentials. Mixed product/reviewer changes are not eligible for this bypass. Inspect the workflow itself before merging; a green migration gate is **not** proof Claude reviewed that PR.
3. Once installed, open a small synthetic same-repository draft as a writer, mark it ready, verify **claude[bot]** feedback in Conversation or Files changed, and check the exact-revision outcome artifact. Verify Codex and ordinary checks remain independent. Reopen without pushing, then push a new commit to test exact-revision dedup and fresh feedback. Check a genuine Dependabot update separately. An official plugin intentional skip is visible in the job summary and should not be mistaken for a fresh review.
4. Run `node --test tests/claude-review.test.mjs` for offline fixtures, and `npm run build && npm test`, `npm run lint`, and `npm run typecheck` for local validation. Those tests use synthetic data and do not spend Claude usage.

Concurrent runs for the same PR/base/head serialize. If enabling merge queue, require **Claude review gate** on individual PRs before queue entry; the unchanged merge-group gate relies on that prerequisite and does not run another review.

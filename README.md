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

The build embeds a public PostHog project token. Override it with `POSTHOG_PROJECT_TOKEN` if needed. Never put personal API keys or admin secrets in the website. The browser imports the SDK only after opt-in on `tabletopledger.com` or `www.tabletopledger.com`. Previews and local development stay silent. The footer lets visitors withdraw consent and clear their tab state. The expanded analytics notice asks previous opt-ins to choose again. Earlier refusals still apply.

| Event | Purpose |
| --- | --- |
| `$pageview` | One native view per consented document or back/forward cache restoration |
| `$pageleave` | SDK exit beacon carrying the matching pageview ID and elapsed seconds for an active session |
| `website_page_view` | Compatibility with the existing Website acquisition dashboard |
| `website_app_store_click` | Outbound App Store click with an allowlisted `cta_position` |
| `$autocapture` | A click signal only for that same App Store action so a fast conversion is treated as engagement |
| `$web_vitals` | A numeric LCP, INP or CLS measurement for a consented visit |
| `$exception` | A grouped script error, unhandled rejection or same-origin resource failure |

Use **one** view series and **one** click series per report. The native events and compatibility events describe the same actions. The App Store Connect campaign `Ledger Website` reports downloads separately, subject to Apple's thresholds and reporting delay. Clicks alone cannot establish installs. Override the outbound URL with `APP_STORE_CAMPAIGN_URL` only for a valid Apple link for this app.

### Website reporting

The PostHog goal **Website · App Store click** counts `website_app_store_click` with `site = tabletopledger.com`, excluding the two test campaigns below. The Website acquisition reports apply the same filters. Use the goal for click intent. Compare the resulting funnel with aggregate App Store Connect downloads separately.

For internal use, start at [analytics choices](https://tabletopledger.com/privacy?analytics=internal#analytics). The link silences the tab. Select **Turn off analytics** to keep this browser excluded across visits. Repeat on other devices or profiles. No account or IP lookup is used. Untagged internal visits with consent can still count.

For QA, append `?analytics=internal`, `?utm_campaign=chatgpt-test-campaign` or `?utm_campaign=chatgpt_test_campaign` to the first URL. These visits skip the SDK, including on later pages in the same tab when session storage is available. This does not change the browser's saved choice. Regular ChatGPT referrals and ad campaigns still qualify. App Store links still go to Apple, so use the intercepted browser tests to avoid generating campaign traffic.

### Performance and errors

After opt-in, `web-vitals` reads the browser's performance entries, which may include the initial load. LCP measures when the largest visible content appears, INP measures response time after interactions, and CLS measures unexpected layout movement. LCP and INP use milliseconds. CLS is a unitless score. Missing readings are omitted. Browser support, interaction and page visibility affect availability. Compare the 75th percentile per page once there are enough observations. After withdrawal, measurements resume only on the next document with consent.

Filter Error Tracking on `site = tabletopledger.com`. The site reports up to five distinct failure groups per view. It sends fixed descriptions, known error classes and resource categories. Only the known analytics entry script can contribute a line and column. No original messages, arbitrary file names, raw stacks, DOM elements, form contents or promise rejection values leave the browser. Failures before opt-in or before the analytics code starts cannot be observed. Click tracking cannot tell whether the App Store opened successfully.

### What the weekly digest measures

PostHog groups consented events by the random tab visitor ID and the SDK's UUIDv7 session ID. We restore active sessions across full page loads using tab storage. Sessions expire after 30 minutes of inactivity or 24 hours total. A visitor represents a browser tab and can span multiple sessions. Opening a new tab or blocking storage can increase visitor counts. Session duration measures elapsed event time. Browsers can drop exit beacons, especially when the OS kills a background tab.

By default a [bounce](https://posthog.com/docs/web-analytics/dashboard#bounce-rate) has one view, under ten seconds and no captured interaction. Only App Store clicks send the engagement signal. General DOM autocapture, replay, SDK persistence, person profiles and geographic enrichment stay disabled. The event allowlist rebuilds URLs from the site origin and known paths, and referrers from recognized domains. It drops query strings, fragments, element text, arbitrary attributes and full referrer paths. Add intentional campaign categories to `src/attribution.mjs` before publishing links.

### Verify after deployment

1. Run `npm run browser` for positive checks with real browser measurements, synthetic errors, and intercepted ingestion and App Store navigation. Confirm in production that visits without consent, declined visits and tagged QA tabs produce no PostHog requests. No live conversion is required.
2. In PostHog Activity, filter on `site = tabletopledger.com` for genuine consented traffic. Check for a native and custom view per page, matching exit IDs, and one outbound event plus a click signal per App Store click. Inspect available `$web_vitals` values and `$exception` groups. Check that paths and attribution stay bounded. A quiet site can legitimately have no error reports.
3. Compare a full post-deployment week of native views with the existing custom view series over identical UTC dates. Check Web Analytics sessions, entry paths, bounce rate and duration. The weekly digest uses seven completed project days. Historical custom views are not backfilled. The digest is project-wide, so check for other sources of session-bearing `$screen` or `$pageview` events if totals diverge.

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

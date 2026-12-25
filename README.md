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

The policy, analysis and publishing jobs check out the exact `main` base SHA with checkout credentials disabled. For first installation, when neither the workflow nor helper exists on the base, they load only the standalone helper from the immutable bootstrap commit shown in the workflow. Inspect it before approving installation. No job checks out the PR head, installs PR dependencies or executes PR code. Keep fork write tokens and fork secrets disabled, and restrict same-repository workflow editing to trusted maintainers. An absent helper on an installed base fails closed.

The analysis job uses the pinned official Claude Code Action's subscription OAuth and structured output support. It has a read-only repository token, no project settings or plugins, and no execution tools. The exact, bounded diff is untrusted input; the model returns structured findings and cannot post directly. A separate trusted publisher without the Claude credential validates the findings, checks the PR head and base again, and uses only pull-request write permission to post a COMMENT review. Missing credentials, oversized diffs, malformed or missing results and API failures fail the gate.

### Maintainer setup and verification

1. On a machine signed into Claude Code with an eligible Pro or Max subscription, run `claude setup-token`. In repository Settings → Secrets and variables → Actions, create `CLAUDE_CODE_OAUTH_TOKEN` with that token. For Dependabot, separately add the same secret name in Settings → Secrets and variables → Dependabot (use a separately generated token if available). This uses the subscription authentication supported by the [official action](https://github.com/anthropics/claude-code-action/blob/main/docs/setup.md); no Anthropic API key or Claude GitHub App installation is needed. Usage is subject to your subscription limits and extra-usage settings; leave extra usage disabled if you do not want overage charges. Never put values in files, logs or PRs. GitHub supplies the job token. Keep the requested permissions narrow. If repository policy downgrades review writes, submission fails visibly. Check the job permissions before enabling a required check.
2. After the workflow and helper land on the base branch, open a small synthetic same-repository draft as a writer. Verify the policy skip, mark ready, and check for one github-actions[bot] Claude review on the current commit under Conversation, with any findings under Files changed. Confirm Codex still runs independently. Reopen without pushing and verify the existing review is reused. Push a new commit and verify a fresh review. Check a genuine Dependabot update separately. Never test with private data.
3. Run `node --test tests/claude-review.test.mjs` for offline fixtures. For full local validation run `npm run build` before `npm test`.

Concurrent runs for the exact PR head and base revision serialize. A submitted Actions review with the matching head commit and base/head marker suppresses repeat calls. A failed submission can require another subscription review on retry. If enabling merge queue, require **Claude review gate** on individual PRs before queue entry. The same gate on merge groups performs no API calls and relies on that prerequisite. Failed or cancelled eligible jobs do not satisfy the PR gate.

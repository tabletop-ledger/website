import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { paths, siteOrigin } from "../src/content.mjs";
import { test } from "node:test";
async function launch(t) {
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const fallback =
    !existsSync(chromium.executablePath()) && existsSync(chrome) ? chrome : undefined;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || fallback });
  t.after(() => browser.close());
  return browser;
}
const types = {
  ".html": "text/html;charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".xml": "application/xml",
  ".txt": "text/plain",
};
async function context(b, opts = {}) {
  const c = await b.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ...opts,
  });
  // Chromium can outlive the document when flushing a beacon. Keep even those
  // requests off production, and let the browser use its real sendBeacon.
  const original = await readFile("dist/assets/analytics.js", "utf8");
  const bundle = original.replace(
    'api_host:"https://us.i.posthog.com"',
    'opt_out_useragent_filter:true,api_host:"https://ingest.test"',
  );
  assert.notEqual(bundle, original, "replace production ingestion before serving test assets");
  const requests = [];
  await c.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "tabletopledger.com") {
      let p = url.pathname === "/" ? "/index.html" : url.pathname.replace(/\/$/, "");
      if (!extname(p)) p += ".html";
      try {
        await route.fulfill({
          status: 200,
          contentType: types[extname(p)] || "application/octet-stream",
          body: p === "/assets/analytics.js" ? bundle : await readFile("dist" + p),
        });
      } catch {
        await route.fulfill({ status: 404, body: "not found" });
      }
    } else if (url.hostname === "apps.apple.com") {
      await route.fulfill({ contentType: "text/html", body: "<title>App Store</title>" });
    } else if (url.origin === "https://ingest.test") {
      requests.push(route.request());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: '{"status":1,"featureFlags":{},"sessionRecording":false}',
        headers: { "access-control-allow-origin": "*" },
      });
    } else await route.abort();
  });
  const events = (name) =>
    requests
      .filter((r) => r.method() === "POST")
      .flatMap((r) => {
        const body =
          new URL(r.url()).searchParams.get("compression") === "base64"
            ? Buffer.from(r.postData(), "base64").toString("utf8")
            : r.postData();
        return JSON.parse(body).batch;
      })
      .filter((e) => !name || e.event === name);
  return { context: c, requests, events };
}
test("desktop consent, attribution, withdrawal and page integrity", async (t) => {
  const b = await launch(t);
  const {
    context: d,
    requests,
    events,
  } = await context(b, { viewport: { width: 1440, height: 1000 } });
  const page = await d.newPage();
  await page.clock.install();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(
    "https://tabletopledger.com/?utm_source=chatgpt&utm_medium=ai&utm_campaign=ledger-website&email=secret@example.com#private-anchor",
    { referer: "https://chatgpt.com/c/private-conversation" },
  );
  await page.waitForSelector("[data-consent-banner]:visible");
  await page.waitForTimeout(500);
  assert.equal(requests.length, 0, "no SDK traffic before consent");
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images].map((i) => {
        i.loading = "eager";
        return i.decode().catch(() => {});
      }),
    );
  });
  await page.screenshot({ path: "/tmp/ledger-website-desktop.png", fullPage: true });
  await page.screenshot({ path: "/tmp/ledger-website-desktop-top.png" });
  await page.getByRole("button", { name: "Allow analytics", exact: true }).click();
  const waitForViews = (count) =>
    t.waitFor(() => {
      assert.equal(events("$pageview").length, count);
      assert.equal(events("website_page_view").length, count);
    });
  await waitForViews(1);
  const entry = events("$pageview")[0].properties;
  assert.match(
    entry.$session_id,
    /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
  );
  assert.ok(entry.distinct_id && entry.$pageview_id);
  assert.equal(entry.$current_url, siteOrigin + "/");
  assert.equal(events("$autocapture").length, 0);

  // Playwright disables the back-forward cache. Simulate its lifecycle while
  // the page is still attached so the browser's exit beacon is observable.
  const transition = (name) =>
    page.evaluate((type) => {
      window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
    }, name);
  await page.clock.fastForward(12_000);
  await transition("pagehide");
  await transition("pagehide");
  await t.waitFor(() => assert.equal(events("$pageleave").length, 1));
  const leave = events("$pageleave")[0].properties;
  assert.equal(leave.$pageview_id, entry.$pageview_id);
  assert.equal(leave.$prev_pageview_id, entry.$pageview_id);
  assert.equal(leave.$prev_pageview_pathname, "/");
  const elapsed =
    (Date.parse(events("$pageleave")[0].timestamp) - Date.parse(events("$pageview")[0].timestamp)) /
    1000;
  assert.ok(elapsed >= 12);
  assert.equal(leave.$prev_pageview_duration, elapsed);
  await transition("pageshow");
  await waitForViews(2);
  assert.notEqual(events("$pageview")[1].properties.$pageview_id, entry.$pageview_id);
  assert.equal(events("$pageleave").length, 1);

  await page.locator('[data-app-store="hero"]').click();
  await page.waitForURL("https://apps.apple.com/**");
  await t.waitFor(() => {
    assert.equal(events("website_app_store_click").length, 1);
    assert.equal(events("$autocapture").length, 1);
  });
  assert.equal(events("website_app_store_click")[0].properties.cta_position, "hero");
  assert.equal(events("$autocapture")[0].properties.$event_type, "click");
  assert.equal(events("$autocapture")[0].properties.cta_position, "hero");
  await page.goto(siteOrigin + "/board-game-journal");
  await waitForViews(3);
  assert.equal(events("$pageview")[2].properties.$pathname, "/board-game-journal");
  await page.goto(siteOrigin + "/privacy");
  await waitForViews(4);
  assert.equal(events("$autocapture").length, 1);
  assert.equal(events("website_app_store_click").length, 1);
  for (const { properties: props } of events()) {
    assert.equal(props.$session_id, entry.$session_id);
    assert.equal(props.distinct_id, entry.distinct_id);
    assert.equal(props.campaign, "ledger-website");
    assert.equal(props.utm_campaign, "ledger-website");
    assert.equal(props.utm_source, "chatgpt");
    assert.equal(props.utm_medium, "ai");
    assert.equal(props.$referrer, "https://chatgpt.com/");
    assert.equal(props.$referring_domain, "chatgpt.com");
    assert.equal(props.$host, "tabletopledger.com");
    assert.equal(props.$pathname, props.page_path);
    assert.equal(props.$current_url, siteOrigin + props.page_path);
    assert.equal(props.$process_person_profile, false);
    assert.equal(props.$geoip_disable, true);
  }
  assert.doesNotMatch(
    JSON.stringify(events()),
    /secret@|private-conversation|private-anchor|\$elements|\$el_text|\$device_id/,
  );
  const turnOff = page.getByRole("button", { name: "Turn off analytics" });
  await turnOff.click();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("ledger-website-visit-v1")), null);
  const off = requests.length;
  await transition("pagehide");
  await transition("pageshow");
  await page.waitForTimeout(300);
  assert.equal(requests.length, off, "no exit or restore telemetry after withdrawal");
  await page.locator('[data-privacy-controls] [data-consent-choice="accept"]').click();
  await waitForViews(5);
  const renewed = events("$pageview").at(-1).properties;
  assert.notEqual(renewed.distinct_id, entry.distinct_id);
  assert.notEqual(renewed.$session_id, entry.$session_id);
  await turnOff.click();
  const count = requests.length;
  for (const path of paths) {
    await page.goto("https://tabletopledger.com" + path);
    assert.equal(await page.locator("h1").count(), 1);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      "desktop overflow " + path,
    );
    await page.evaluate(async () => {
      await Promise.all(
        [...document.images].map((i) => {
          i.loading = "eager";
          return i.decode();
        }),
      );
    });
    assert.equal(
      await page
        .locator("img")
        .evaluateAll((a) => a.filter((x) => !x.complete || !x.naturalWidth).length),
      0,
      "missing image " + path,
    );
  }
  assert.equal(requests.length, count, "no post-optout traffic");
  assert.deepEqual(errs, []);
  await d.close();
});

test("mobile consent dismissal and page layout", async (t) => {
  const b = await launch(t);
  const { context: m, requests } = await context(b, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
    hasTouch: true,
  });
  const phone = await m.newPage();
  await phone.goto("https://tabletopledger.com/");
  await phone.waitForSelector("[data-consent-banner]:visible");
  await phone.getByRole("button", { name: "No thanks" }).click();
  await phone.evaluate(async () => {
    await Promise.all(
      [...document.images].map((i) => {
        i.loading = "eager";
        return i.decode();
      }),
    );
  });
  await phone.screenshot({ path: "/tmp/ledger-website-mobile.png", fullPage: true });
  await phone.screenshot({ path: "/tmp/ledger-website-mobile-top.png" });
  for (const path of paths) {
    await phone.goto("https://tabletopledger.com" + path);
    assert.ok(
      await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      "mobile overflow " + path,
    );
  }
  assert.equal(requests.length, 0, "declining analytics prevents all tracking");
  await m.close();
});

test("idle exits do not extend sessions, and withdrawal in another tab stops tracking", async (t) => {
  const b = await launch(t);
  const { context: c, requests, events } = await context(b);
  const page = await c.newPage();
  await page.clock.install();
  await page.goto(siteOrigin + "/?utm_campaign=ledger-website");
  await page.getByRole("button", { name: "Allow analytics", exact: true }).click();
  await t.waitFor(() => assert.equal(events("$pageview").length, 1));
  const entry = events("$pageview")[0].properties;
  await page.clock.fastForward(31 * 60 * 1000);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent("error")));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await page.goto(siteOrigin + "/privacy");
  await t.waitFor(() => assert.equal(events("$pageview").length, 2));
  const next = events("$pageview")[1].properties;
  assert.equal(events("$pageleave").length, 0);
  assert.equal(events("$exception").length, 0);
  assert.equal(next.distinct_id, entry.distinct_id);
  assert.notEqual(next.$session_id, entry.$session_id);
  assert.equal(next.campaign, "none");

  const other = await c.newPage();
  await other.goto(siteOrigin + "/privacy");
  await t.waitFor(() => assert.equal(events("website_page_view").length, 3));
  assert.notEqual(events("$pageview")[2].properties.distinct_id, entry.distinct_id);
  await other.getByRole("button", { name: "Turn off analytics" }).click();
  await page.getByText("Analytics is off.", { exact: true }).waitFor();
  const afterOptOut = requests.length;
  await page.locator('[data-app-store="nav"]').click();
  await page.waitForURL("https://apps.apple.com/**");
  assert.equal(requests.length, afterOptOut);
  assert.equal(events("website_app_store_click").length, 0);
  await c.close();
});

test("internal and test visits stay silent across pages without changing browser consent", async (t) => {
  const b = await launch(t);
  const { context: c, requests, events } = await context(b);
  const first = await c.newPage();
  await first.goto(siteOrigin);
  await first.getByRole("button", { name: "Allow analytics", exact: true }).click();
  await t.waitFor(() => assert.equal(events("website_page_view").length, 1));
  const visit = await first.evaluate(() => sessionStorage.getItem("ledger-website-visit-v1"));
  for (const query of [
    "analytics=internal",
    "utm_campaign=chatgpt-test-campaign",
    "utm_campaign=chatgpt_test_campaign",
    "utm_campaign=launch&utm_campaign=ChatGPT+Test+Campaign",
    "stored-test",
  ]) {
    const page = await c.newPage();
    const prior = JSON.parse(visit);
    if (query === "stored-test") prior.attribution.campaign = "chatgpt-test-campaign";
    await page.addInitScript((state) => {
      if (location.search) sessionStorage.setItem("ledger-website-visit-v1", state);
    }, JSON.stringify(prior));
    const before = requests.length;
    await page.goto(siteOrigin + "/?" + query);
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent("error")));
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("ledger-website-visit-v1")),
      null,
    );
    await page.getByRole("button", { name: "Analytics choices" }).click();
    await page.getByText(/Analytics is off in this tab/).waitFor();
    assert.equal(await page.getByRole("button", { name: "Allow analytics" }).count(), 0);
    assert.equal(
      await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .some((entry) => /module.no-external-|web-vitals-/.test(entry.name)),
      ),
      false,
    );
    await page.locator('[data-app-store="nav"]').click();
    await page.waitForURL("https://apps.apple.com/**");
    assert.equal(requests.length, before, query);
    await page.close();
  }
  const regular = await c.newPage();
  await regular.goto(siteOrigin + "/?utm_source=chatgpt&utm_campaign=ledger-chatgpt-ads");
  await t.waitFor(() => assert.equal(events("$pageview").length, 2));
  assert.equal(events("$pageview")[1].properties.campaign, "ledger-chatgpt-ads");
  assert.equal(events("website_app_store_click").length, 0);
  const internal = await c.newPage();
  await internal.goto(siteOrigin + "/privacy?analytics=internal#analytics");
  await internal.getByRole("button", { name: "Turn off analytics" }).click();
  const other = await c.newPage();
  await other.goto(siteOrigin + "/privacy");
  await other.getByText("Analytics is off.", { exact: true }).waitFor();
  assert.equal(events("$pageview").length, 2);
  await c.close();
});

test("an older grant needs renewed consent and an older refusal stays in force", async (t) => {
  const b = await launch(t);
  const { context: c, requests } = await context(b);
  const page = await c.newPage();
  await page.goto(siteOrigin + "/privacy");
  await page.evaluate(() => {
    localStorage.setItem("ledger-website-analytics-v1", "granted");
    sessionStorage.setItem("ledger-website-visit-v1", "stale");
  });
  await page.reload();
  await page.locator("[data-consent-banner]:visible").waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("ledger-website-visit-v1")), null);
  await page.evaluate(() => localStorage.setItem("ledger-website-analytics-v1", "declined"));
  await page.reload();
  await page.getByText("Analytics is off.", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-consent-banner]").isVisible(), false);
  assert.equal(requests.length, 0);
  await c.close();
});

test("consent limits native Core Web Vitals and redacted exceptions", async (t) => {
  const b = await launch(t);
  const { context: c, requests, events } = await context(b);
  const page = await c.newPage();
  const diagnostics = () =>
    page.evaluate(() => {
      const error = new TypeError("secret@example.com");
      error.stack = "secret-stack";
      window.dispatchEvent(
        new ErrorEvent("error", {
          error,
          message: error.message,
          filename: location.origin + "/assets/analytics.js?secret=token",
          lineno: 7,
          colno: 11,
        }),
      );
      window.dispatchEvent(
        new PromiseRejectionEvent("unhandledrejection", {
          promise: Promise.resolve(),
          reason: new Error("secret-rejection"),
        }),
      );
    });
  const hide = () =>
    page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.visibilityState;
    });
  await page.goto(siteOrigin + "/privacy?secret=token");
  await page.waitForFunction(
    () => performance.getEntriesByName("first-contentful-paint").length > 0,
  );
  await diagnostics();
  assert.equal(requests.length, 0);
  const loadedVitals = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .some((entry) => entry.name.includes("/assets/web-vitals-")),
    );
  assert.equal(await loadedVitals(), false);
  await page.locator('[data-consent-banner] [data-consent-choice="accept"]').click();
  await t.waitFor(async () => {
    assert.equal(events("$pageview").length, 1);
    assert.equal(await loadedVitals(), true);
  });
  await diagnostics();
  await diagnostics();
  await t.waitFor(() => assert.equal(events("$exception").length, 2));

  // Trigger an interaction above web-vitals' 40 ms threshold. Wait for real
  // Event Timing entries before flushing final metrics, independent of CI speed.
  await page.evaluate(() => {
    const target = document.querySelector("h1");
    const observer = new PerformanceObserver((list) => {
      if (
        list
          .getEntries()
          .some((entry) => entry.target === target && entry.interactionId && entry.duration >= 40)
      ) {
        observer.disconnect();
        window.clickMeasured = true;
      }
    });
    observer.observe({ type: "event", durationThreshold: 40 });
    target.addEventListener("click", () => {
      target.textContent = "secret-heading";
      const end = performance.now() + 80;
      while (performance.now() < end) {
        /* Deliberately delay this paint. */
      }
    });
  });
  await page.locator("h1").click();
  await page.waitForFunction(() => window.clickMeasured);
  await hide();
  await t.waitFor(() => assert.equal(events("$web_vitals").length, 3));
  const metrics = Object.assign({}, ...events("$web_vitals").map((e) => e.properties));
  assert.ok(metrics.$web_vitals_LCP_value > 0);
  assert.ok(metrics.$web_vitals_INP_value >= 40);
  assert.ok(metrics.$web_vitals_CLS_value >= 0);
  const exceptions = Object.fromEntries(
    events("$exception").map(({ properties: p }) => [p.error_kind, p.$exception_list[0]]),
  );
  assert.equal(exceptions.runtime.type, "TypeError");
  assert.equal(exceptions.runtime.value, "Uncaught website error");
  assert.equal(exceptions.runtime.stacktrace.frames[0].filename, "/assets/analytics.js");
  assert.equal(exceptions.rejection.value, "Unhandled promise rejection");
  assert.doesNotMatch(
    JSON.stringify(events()),
    /secret|\$web_vitals_\w+_event|\$elements|\$el_text/,
  );
  assert.equal(events("$exception").length, 2, "repeated failures are deduplicated");

  // Start a fresh measurement and withdraw before final metrics flush.
  await page.reload();
  await t.waitFor(async () => {
    assert.equal(events("website_page_view").length, 2);
    assert.equal(await loadedVitals(), true);
  });
  await page.getByRole("button", { name: "Turn off analytics" }).click();
  await diagnostics();
  await hide();
  await page.waitForLoadState("networkidle");
  assert.equal(events("$exception").length, 2);
  assert.equal(events("$web_vitals").length, 3);
  await c.close();
});

test("design controls, contrast, responsive layout and device frames stay consistent", async (t) => {
  const b = await launch(t);
  for (const width of [320, 390, 768, 1024, 1440]) {
    const { context: c, requests } = await context(b, { viewport: { width, height: 900 } });
    const page = await c.newPage();
    await page.goto(siteOrigin + "/");
    const banner = page.locator("[data-consent-banner]");
    await banner.waitFor({ state: "visible" });
    const consentSizes = await banner
      .locator("button")
      .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
    assert.equal(consentSizes[0], consentSizes[1]);
    assert.ok(consentSizes.every((height) => height >= 48));
    await page.getByRole("button", { name: "No thanks" }).click();
    // WCAG contrast ratio of the shared colors against their actual surfaces.
    const ratios = await page.evaluate(() => {
      const rgb = (value) => value.match(/\d+/g).slice(0, 3).map(Number);
      const luminance = (value) =>
        rgb(value)
          .map((x) => x / 255)
          .map(
            (x, i) =>
              (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) *
              [0.2126, 0.7152, 0.0722][i],
          )
          .reduce((sum, x) => sum + x, 0);
      const contrast = (a, b) => {
        const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
        return (high + 0.05) / (low + 0.05);
      };
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      const cream = style("body").backgroundColor;
      const primary = style(".hero-actions .primary");
      const secondary = style(".hero-actions .secondary");
      return {
        body: contrast(style(".hero-body").color, cream),
        platform: contrast(style(".platform-line").color, cream),
        primary: contrast(primary.color, primary.backgroundColor),
        secondary: contrast(secondary.color, cream),
        outline: contrast(secondary.borderTopColor, cream),
        sample: contrast(
          style(".sample-copy p:not(.lead-short)").color,
          style(".sample-section").backgroundColor,
        ),
      };
    });
    const { outline, ...textRatios } = ratios;
    for (const [name, ratio] of Object.entries(textRatios)) {
      assert.ok(ratio >= 4.5, `text contrast: ${name} at ${width}: ${ratio}`);
    }
    assert.ok(outline >= 3, `outline contrast: ${outline}`);
    const design = await page.evaluate(async () => {
      const art = document.querySelector(".forest-art");
      await art.decode();
      const bounds = (selector) => document.querySelector(selector).getBoundingClientRect();
      const front = bounds(".device-front .screen");
      const back = bounds(".device-back .screen");
      const buttons = [...document.querySelectorAll(".hero-actions .button")];
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        artLoaded: art.naturalWidth > 0,
        artBelowCopy: bounds(".platform-line").bottom <= bounds(".forest-art").top,
        buttons: buttons.map((el) => ({
          height: el.getBoundingClientRect().height,
          radius: getComputedStyle(el).borderRadius,
          font: getComputedStyle(el).fontSize,
        })),
        noPhoneOverlap: front.right <= back.left,
      };
    });
    assert.equal(design.overflow, false, `home overflows at ${width}`);
    assert.equal(design.artLoaded, true);
    assert.equal(design.artBelowCopy, true);
    assert.equal(design.noPhoneOverlap, true);
    assert.deepEqual(design.buttons[0], design.buttons[1]);
    assert.ok(design.buttons[0].height >= 48);
    assert.equal(
      await page
        .locator(".device-front .screen")
        .evaluate((el) => getComputedStyle(el, "::after").content),
      '""',
      "hardware cutout is decorative CSS rather than a modified screenshot",
    );
    for (const path of paths) {
      await page.goto(siteOrigin + path);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `page ${path} overflows at ${width}`,
      );
    }
    assert.equal(requests.length, 0);
    await c.close();
  }
});

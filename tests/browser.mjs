import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { paths } from "../src/content.mjs";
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
  ".xml": "application/xml",
  ".txt": "text/plain",
};
const results = [];
async function context(b, opts = {}) {
  const c = await b.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ...opts,
  });
  await c.addInitScript(() => {
    window.__testBeacons = [];
    navigator.sendBeacon = (url, data) => {
      Promise.resolve(data instanceof Blob ? data.text() : String(data)).then((body) =>
        window.__testBeacons.push({ url, body }),
      );
      return true;
    };
  });
  await c.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "tabletopledger.com") {
      let p = url.pathname === "/" ? "/index.html" : url.pathname.replace(/\/$/, "");
      if (!extname(p)) p += ".html";
      try {
        await route.fulfill({
          status: 200,
          contentType: types[extname(p)] || "application/octet-stream",
          body:
            p === "/assets/analytics.js"
              ? Buffer.from(
                  (await readFile("dist" + p, "utf8")).replace(
                    /api_host:.*?posthog.com./,
                    "opt_out_useragent_filter:true,api_host:" +
                      JSON.stringify("https://us.i.posthog.com"),
                  ),
                )
              : await readFile("dist" + p),
        });
      } catch {
        await route.fulfill({ status: 404, body: "not found" });
      }
    } else if (url.hostname === "posthog.com" || url.hostname.endsWith(".posthog.com")) {
      results.push({
        path: url.pathname,
        body: route.request().postData(),
        method: route.request().method(),
      });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: '{"status":1,"featureFlags":{},"sessionRecording":false}',
        headers: { "access-control-allow-origin": "*" },
      });
    } else await route.abort();
  });
  return c;
}
test("desktop consent, attribution, withdrawal and page integrity", async (t) => {
  const b = await launch(t);
  const d = await context(b, { viewport: { width: 1440, height: 1000 } }),
    page = await d.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(
    "https://tabletopledger.com/?utm_source=chatgpt&utm_medium=ai&utm_campaign=ledger-website&email=secret@example.com",
    { referer: "https://chatgpt.com/c/private-conversation" },
  );
  await page.waitForSelector("[data-consent-banner]:visible");
  await page.waitForTimeout(500);
  assert.equal(results.length, 0, "no SDK traffic before consent");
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
  await page.waitForTimeout(3000);
  console.log(
    "intercepted requests after opt-in:",
    results.map((x) => x.path),
  );
  assert.ok(
    results.some((x) => x.body?.includes("website_page_view")),
    "page event captured",
  );
  const body = results.map((x) => x.body || "").join("\n");
  assert.ok(
    !body.includes("secret@example.com") && !body.includes("private-conversation"),
    "private attribution not transmitted",
  );
  assert.ok(body.includes("ledger-website"), "recognized campaign present");
  await page
    .locator('[data-app-store="hero"]')
    .evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
  await page.locator('[data-app-store="hero"]').click();
  await page.waitForTimeout(900);
  const beacons = (await page.evaluate(() => window.__testBeacons)).map((x) => ({
    ...x,
    body: x.url.includes("compression=base64")
      ? Buffer.from(x.body, "base64").toString("utf8")
      : x.body,
  }));
  assert.ok(
    [...results, ...beacons].some((x) => x.body?.includes("website_app_store_click")),
    "outbound click captured",
  );
  const observed = JSON.parse(beacons[0].body).batch[0];
  assert.equal(observed.properties.cta_position, "hero");
  assert.equal(observed.properties.$process_person_profile, false);
  const pageEvent = JSON.parse(results.find((x) => x.body?.includes("website_page_view")).body)
    .batch[0];
  assert.equal(observed.properties.distinct_id, pageEvent.properties.distinct_id);
  assert.ok(!JSON.stringify(beacons).includes("secret@example.com"), "no sensitive data in beacon");
  await page.goto("https://tabletopledger.com/board-game-journal");
  await page.waitForTimeout(800);
  assert.ok(
    results.some(
      (x) => x.body?.includes("board-game-journal") && x.body?.includes("ledger-website"),
    ),
    "campaign persists within a tab",
  );
  await page.goto("https://tabletopledger.com/privacy");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Turn off analytics" }).click();
  await page.waitForTimeout(300);
  const count = results.length;
  await page.goto("https://tabletopledger.com/");
  await page.waitForTimeout(600);
  assert.equal(results.length, count, "no post-optout traffic");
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
  assert.deepEqual(errs, []);
  await d.close();
});

test("mobile consent dismissal and page layout", async (t) => {
  const b = await launch(t);
  const m = await context(b, {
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
  await m.close();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { paths, siteOrigin, faqs, storeLink } from "../src/content.mjs";
test("all pages are built, have unique metadata and canonical URL", async () => {
  const titles = new Set();
  for (const path of paths) {
    const html = await readFile("dist" + (path === "/" ? "/index.html" : path + ".html"), "utf8");
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, path);
    assert.match(html, /name="description" content="[^"]+"/);
    assert.ok(html.includes('rel="canonical" href="' + siteOrigin + path + '"'), path);
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(!titles.has(title), path);
    titles.add(title);
    for (const m of html.matchAll(/href="(\/[^"#]+)"/g)) {
      const link = m[1];
      if (link.startsWith("/images/") || link.endsWith(".css")) await readFile("dist" + link);
      else assert.ok(paths.includes(link), "broken " + link);
    }
    for (const m of html.matchAll(/<img[^>]+src="(\/images\/[^"]+)"/g))
      await readFile("dist" + m[1]);
  }
  const site = await readFile("dist/sitemap.xml", "utf8");
  for (const path of paths) assert.ok(site.includes("<loc>" + siteOrigin + path + "</loc>"));
});

test("search and AI discovery retain crawlable structured content", async () => {
  const robots = await readFile("dist/robots.txt", "utf8");
  assert.match(robots, /User-agent: OAI-SearchBot\nAllow: \/\n/);
  assert.ok(robots.includes("Sitemap: " + siteOrigin + "/sitemap.xml"));
  for (const path of paths) {
    const html = await readFile("dist" + (path === "/" ? "/index.html" : path + ".html"), "utf8");
    assert.match(html, /name="robots" content="index,follow,max-image-preview:large"/);
    assert.ok(html.includes('property="og:url" content="' + siteOrigin + path + '"'));
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
      ([, data]) => JSON.parse(data),
    );
    assert.equal(schemas.find((schema) => schema["@type"] === "WebPage").url, siteOrigin + path);
    if (path === "/") {
      const app = schemas.find((schema) => schema["@type"] === "SoftwareApplication");
      assert.equal(app.downloadUrl, storeLink);
      assert.equal(app.offers.price, "0");
      const faq = schemas.find((schema) => schema["@type"] === "FAQPage");
      assert.deepEqual(
        faq.mainEntity.map(({ name, acceptedAnswer }) => [name, acceptedAnswer.text]),
        faqs,
      );
      assert.equal((html.match(/<details>/g) || []).length, faqs.length);
    }
  }
});

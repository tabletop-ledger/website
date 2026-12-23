import assert from "node:assert/strict";
import { test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { verifiedApp } from "../.catalog-test-dist/lib/board-games/app-check.js";
import {
  catalogLookup,
  parseCatalogRequest,
} from "../.catalog-test-dist/lib/board-games/catalog.js";
import handler from "../.catalog-test-dist/api/board-games/index.js";
import { reportCacheMetric } from "../.catalog-test-dist/lib/board-games/cache-metrics.js";
import { cachedCatalogLookup } from "../.catalog-test-dist/lib/board-games/cache.js";

const makeRow = (id, name, kind = "game", yearPublished = null) => ({
  id: "aa136100-0b18-4441-a3ae-0e22fd7665" + id,
  name,
  kind,
  yearPublished,
  thumbnail: "/no-redistribution",
});

test("validates operation, arguments, UUID and normalized search", () => {
  assert.deepEqual(
    parseCatalogRequest({ operation: "search", query: "  Dune  " }),
    { operation: "search", query: "Dune" },
  );
  assert.equal(
    parseCatalogRequest({ operation: "search", query: "G" }),
    undefined,
  );
  assert.equal(
    parseCatalogRequest({ operation: "search", query: "Dune\nDune" }),
    undefined,
  );
  assert.equal(
    parseCatalogRequest({ operation: "search", query: "a".repeat(81) }),
    undefined,
  );
  assert.equal(
    parseCatalogRequest({
      operation: "search",
      query: "Dune",
      url: "https://example.com",
    }),
    undefined,
  );
  assert.equal(
    parseCatalogRequest({ operation: "expansions", gameId: "../suggest" }),
    undefined,
  );
});

test("accepts and forwards a two-character game title", async () => {
  const input = parseCatalogRequest({ operation: "search", query: "  Go  " });
  assert.deepEqual(input, { operation: "search", query: "Go" });
  const result = await catalogLookup(input, "synthetic-token", async (path) => {
    assert.equal(path, "/v1/suggest?q=Go&limit=20");
    return Response.json({ data: [makeRow("20", "Go")] });
  });
  assert.deepEqual(result.data.map((game) => game.name), ["Go"]);
});

test("forwards a bounded BGDB lookup and keeps distinct Dune editions, without covers", async () => {
  const dune = makeRow("00", "Dune", "game", 2019);
  const items = [
    dune,
    { kind: "family", name: "Dune" },
    makeRow("01", "Ix", "expansion"),
    makeRow("02", "Dune", "game", 1979),
    dune,
    makeRow("03", "Dune", "game", 1984),
    makeRow("04", "Dune CCG"),
    makeRow("05", "Dune: Imperium"),
    makeRow("06", "Uprising"),
  ];
  const result = await catalogLookup(
    { operation: "search", query: "Dune" },
    "synthetic-token",
    async (path, key) => {
      assert.equal(path, "/v1/suggest?q=Dune&limit=20");
      assert.equal(key, "synthetic-token");
      return Response.json({ data: items });
    },
  );
  assert.equal(result.provider, "bgdb");
  assert.deepEqual(
    result.data.map((g) => g.yearPublished),
    [2019, 1979, 1984, null, null],
  );
  assert.equal(
    result.data.some((g) => "thumbnail" in g),
    false,
  );
});

test("returns only explicitly related expansion rows and maps errors safely", async () => {
  const gameId = makeRow("10", "Base").id;
  const input = { operation: "expansions", gameId };
  const expansion = makeRow("11", "Expansion", "expansion");
  const result = await catalogLookup(input, "synthetic-token", async (path) => {
    assert.equal(path, "/v1/games/" + gameId);
    return Response.json({
      data: {
        kind: "game",
        relations: {
          expansions: [expansion, makeRow("12", "Other game")],
        },
      },
    });
  });
  assert.deepEqual(
    result.data.map((g) => g.id),
    [expansion.id],
  );
  await assert.rejects(
    catalogLookup(
      input,
      "synthetic-token",
      async () =>
        new Response("provider-only body", {
          status: 429,
          headers: { "retry-after": "12" },
        }),
    ),
    {
      status: 429,
      message: "rate_limited",
      provider: { retryAfter: 12, status: 429 },
    },
  );
  await assert.rejects(
    catalogLookup(
      input,
      "synthetic-token",
      async () => new Response("provider-only body", { status: 401 }),
    ),
    { status: 502, message: "upstream_http", provider: { status: 401 } },
  );
  await assert.rejects(
    catalogLookup(input, "synthetic-token", async () =>
      Response.json({ data: {} }),
    ),
    { status: 502, message: "upstream_response" },
  );
});

test("App Check requires a signed, unexpired token for the exact Ledger registration", async () => {
  const config = {
    project: "123456",
    apps: ["1:123456:ios:abcd", "1:123456:ios:ef01"],
  };
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const signatureKey = async () => publicKey;
  const token = async (options = {}) =>
    new SignJWT({})
      .setProtectedHeader({ alg: "RS256", typ: options.typ ?? "JWT" })
      .setIssuer(
        options.iss ?? "https://firebaseappcheck.googleapis.com/123456",
      )
      .setAudience(options.aud ?? "projects/123456")
      .setSubject(options.sub ?? config.apps[0])
      .setExpirationTime(options.exp ?? "10m")
      .sign(options.sign ?? privateKey);
  assert.equal(await verifiedApp(await token(), config, signatureKey), true);
  assert.equal(
    await verifiedApp(
      await token({ sub: config.apps[1] }),
      config,
      signatureKey,
    ),
    true,
  );
  for (const options of [
    { sub: "1:123456:ios:cafe" },
    { sub: "1:123456:ios:abcd0" },
    { exp: 2 },
    { aud: "projects/other" },
    { iss: "https://firebaseappcheck.googleapis.com/other" },
    { typ: "other" },
    { sign: other.privateKey },
  ]) {
    assert.equal(
      await verifiedApp(await token(options), config, signatureKey),
      false,
    );
  }
});

test("HTTP entry point enforces the configured Ledger app IDs before lookup", async (t) => {
  const run = async (method, token) => {
    const headers = {};
    let status, body;
    await handler(
      { method, headers: token ? { "x-firebase-appcheck": token } : {} },
      {
        setHeader: (key, value) => {
          headers[key] = value;
        },
        status: (value) => ({
          json: (payload) => {
            status = value;
            body = payload;
          },
        }),
      },
    );
    return { status, headers, body };
  };
  const envKeys = [
    "BGDB_API_KEY",
    "LEDGER_FIREBASE_PROJECT_NUMBER",
    "LEDGER_FIREBASE_APP_ID",
    "LEDGER_PREVIEW_FIREBASE_APP_ID",
  ];
  const existing = envKeys.map((key) => process.env[key]);
  for (const key of envKeys) delete process.env[key];
  t.after(() => {
    envKeys.forEach((key, index) => {
      if (existing[index] === undefined) delete process.env[key];
      else process.env[key] = existing[index];
    });
  });
  assert.equal((await run("GET")).status, 405);
  assert.equal((await run("POST")).status, 503);
  process.env.BGDB_API_KEY = "synthetic-token";
  process.env.LEDGER_FIREBASE_PROJECT_NUMBER = "123456";
  process.env.LEDGER_FIREBASE_APP_ID = "1:123456:ios:abcd";
  const result = await run("POST");
  assert.equal(result.status, 401);
  assert.equal(result.headers["Cache-Control"], "private, no-store");

  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "fixture", alg: "RS256" };
  const jwks = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ keys: [jwk] }),
  );
  const token = (subject) =>
    new SignJWT({})
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: "fixture" })
      .setIssuer("https://firebaseappcheck.googleapis.com/123456")
      .setAudience("projects/123456")
      .setSubject(subject)
      .setExpirationTime("10m")
      .sign(privateKey);

  const prod = await token("1:123456:ios:abcd");
  const preview = await token("1:123456:ios:ef01");
  const unrelated = await token("1:123456:ios:cafe");
  // Accepted proof reaches request validation; omit content type to stop before BGDB.
  assert.equal((await run("POST", prod)).status, 400);
  assert.equal((await run("POST", preview)).status, 401);
  process.env.LEDGER_PREVIEW_FIREBASE_APP_ID = "1:123456:ios:ef01";
  assert.equal((await run("POST", prod)).status, 400);
  assert.equal((await run("POST", preview)).status, 400);
  assert.equal((await run("POST", unrelated)).status, 401);
  for (const id of [
    "1:123456:ios:abcd",
    "1:654321:ios:ef01",
    "1:123456:ios:ef01-extra",
  ]) {
    process.env.LEDGER_PREVIEW_FIREBASE_APP_ID = id;
    assert.equal((await run("POST", prod)).status, 503);
  }
  assert.equal(jwks.mock.callCount(), 1);
});

test("catalog cache matches exact parsed queries without exposing raw keys", async () => {
  const values = new Map();
  const events = [];
  const cache = () => ({
    get: async (key) => values.get(key),
    set: async (key, result, options) => {
      assert.doesNotMatch(key, /everdell/i);
      assert.equal(options.ttl, 86_400);
      values.set(key, result);
    },
  });
  const result = {
    data: [makeRow("42", "Everdell")].map(({ thumbnail, ...row }) => row),
    provider: "bgdb",
  };
  const load = async () => result;
  const pending = [];
  const lookup = async (query, provider) => {
    const response = await cachedCatalogLookup(
      parseCatalogRequest({ operation: "search", query }),
      "provider-key",
      {
        load: provider,
        report: (event) => events.push(event),
        schedule: (work) => pending.push(work),
        store: cache,
      },
    );
    await Promise.all(pending.splice(0));
    return response;
  };
  assert.deepEqual(await lookup(" Everdell ", load), result);
  assert.deepEqual(
    await lookup("Everdell", () => assert.fail("hit called provider")),
    result,
  );
  assert.deepEqual(await lookup("EVERDELL", load), result);
  assert.deepEqual(await lookup("Éverdell", load), result);
  assert.deepEqual(await lookup("E\u0301verdell", load), result);
  assert.equal(values.size, 4);
  assert.deepEqual(events, ["miss", "hit", "miss", "miss", "miss"]);
});

test("expansion cache uses a longer TTL and does not cache failed or empty lookups", async () => {
  const attempts = [];
  const pending = [];
  const state = new Map();
  const cache = () => ({
    get: async (key) => state.get(key),
    set: async (key, result, options) => {
      assert.equal(options.ttl, 604_800);
      state.set(key, result);
    },
  });
  const input = { operation: "expansions", gameId: makeRow("43", "Game").id };
  const lookup = (load) =>
    cachedCatalogLookup(input, "key", {
      load,
      report: (code) => attempts.push(code),
      schedule: (work) => pending.push(work),
      store: cache,
    });
  const rateLimit = Object.assign(new Error("rate_limited"), { status: 429 });
  await assert.rejects(
    lookup(async () => {
      throw rateLimit;
    }),
    (error) => error === rateLimit,
  );
  await lookup(async () => ({ data: [], provider: "bgdb" }));
  assert.equal(state.size, 0);
  const { thumbnail, ...expansion } = makeRow(
    "44",
    "An Expansion",
    "expansion",
  );
  const result = { data: [expansion], provider: "bgdb" };
  assert.deepEqual(await lookup(async () => result), result);
  await Promise.all(pending);
  assert.deepEqual(
    await lookup(() => assert.fail("hit called provider")),
    result,
  );
  assert.deepEqual(attempts, ["miss", "miss", "miss", "hit"]);
});

test("runtime cache failures and pending writes do not prevent a response", async () => {
  const events = [];
  const pending = [];
  const { thumbnail, ...row } = makeRow("45", "Dune");
  const result = { data: [row], provider: "bgdb" };
  let rejectWrite;
  const write = new Promise((_, reject) => {
    rejectWrite = reject;
  });
  const down = async () => {
    throw new Error("cache unavailable");
  };
  assert.deepEqual(
    await cachedCatalogLookup({ operation: "search", query: "Dune" }, "key", {
      load: async () => result,
      report: (event) => events.push(event),
      schedule: (work) => pending.push(work),
      store: () => ({ get: down, set: () => write }),
    }),
    result,
  );
  assert.equal(pending.length, 1);
  assert.deepEqual(events, ["read_error"]);
  rejectWrite(new Error("cache write unavailable"));
  await Promise.all(pending);
  assert.deepEqual(events, ["read_error", "write_error"]);
});

test("optional PostHog cache events contain only anonymous operational fields", async () => {
  let pending;
  let payload;
  reportCacheMetric(
    { operation: "search", outcome: "hit", query: "Private note" },
    {
      token: "phc_test",
      schedule: (promise) => {
        pending = promise;
      },
      send: async (url, init) => {
        assert.equal(url, "https://us.i.posthog.com/i/v0/e/");
        assert.equal(init.redirect, "error");
        assert.deepEqual(init.headers, { "content-type": "application/json" });
        payload = JSON.parse(init.body);
        return new Response(null, { status: 200 });
      },
    },
  );
  assert.ok(pending);
  await pending;
  assert.deepEqual(payload, {
    api_key: "phc_test",
    event: "board_game_catalog_cache",
    properties: {
      distinct_id: "tabletop-ledger-catalog-api",
      service: "tabletop-ledger-catalog-api",
      operation: "search",
      outcome: "hit",
      $process_person_profile: false,
      $geoip_disable: true,
    },
  });
});

test("PostHog metrics are disabled without a project token and tolerate transport failure", async () => {
  const metric = { operation: "expansions", outcome: "miss" };
  for (const token of ["", "phx_personal"]) {
    reportCacheMetric(metric, {
      token,
      schedule: () => assert.fail("must not schedule"),
    });
  }
  let pending;
  reportCacheMetric(metric, {
    token: "phc_test",
    schedule: (promise) => {
      pending = promise;
    },
    send: async () => {
      throw new Error("offline");
    },
  });
  await assert.doesNotReject(pending);
});

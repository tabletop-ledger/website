import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizeVitals } from "../src/vitals.mjs";

test("Core Web Vitals preserve native timing units and a zero layout shift", () => {
  const metrics = {
    $web_vitals_LCP_value: 1450.5,
    $web_vitals_INP_value: 160,
    $web_vitals_CLS_value: 0,
  };
  assert.deepEqual(
    sanitizeVitals({
      ...metrics,
      $web_vitals_LCP_event: {
        navigationURL: "https://private.example/",
        entries: [{ element: "secret" }],
      },
      $web_vitals_FCP_value: 800,
      $current_url: "private",
      $elements: ["private"],
    }),
    metrics,
  );
  assert.deepEqual(sanitizeVitals({ $web_vitals_CLS_value: 0.075 }), {
    $web_vitals_CLS_value: 0.075,
  });
});

test("invalid, missing and out-of-range vitals are omitted, never coerced to zero", () => {
  for (const value of [null, undefined, -1, NaN, Infinity, "100", {}, 900_000]) {
    assert.equal(sanitizeVitals({ $web_vitals_LCP_value: value }), null);
  }
  assert.equal(sanitizeVitals(undefined), null);
  assert.deepEqual(
    sanitizeVitals({ $web_vitals_CLS_value: "private", $web_vitals_INP_value: 48 }),
    {
      $web_vitals_INP_value: 48,
    },
  );
});

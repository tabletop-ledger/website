import { test } from "node:test";
import assert from "node:assert/strict";
import { startErrors, sanitizeError } from "../src/errors.mjs";

const origin = "https://tabletopledger.com";
function harness() {
  const calls = [];
  const handlers = new Map();
  const page = {
    location: { origin },
    addEventListener(name, fn, capture) {
      handlers.set(name, { fn, capture });
    },
    removeEventListener(name, fn, capture) {
      const listener = handlers.get(name);
      assert.equal(listener.fn, fn);
      assert.equal(listener.capture, capture);
      handlers.delete(name);
    },
  };
  const stop = startErrors((props) => calls.push(props), page);
  const emit = (type, props) => handlers.get(type)?.fn({ target: page, type, ...props });
  return { emit, calls, stop, handlers };
}

test("runtime reports keep only the error class and known script coordinates", () => {
  const { emit, calls } = harness();
  const event = {
    error: new TypeError("private@example.com"),
    filename: origin + "/assets/analytics.js?secret#private",
    lineno: 3,
    colno: 415,
  };
  emit("error", event);
  emit("error", event);
  emit("error", { ...event, filename: "https://unrelated.example/analytics.js" });
  assert.equal(calls.length, 1);
  const out = sanitizeError({ ...calls[0], $exception_list: [{ value: "secret" }] });
  const [item] = out.$exception_list;
  assert.equal(item.type, "TypeError");
  assert.equal(item.mechanism.handled, false);
  assert.deepEqual(item.stacktrace.frames, [
    {
      platform: "web:javascript",
      filename: "/assets/analytics.js",
      lineno: 3,
      colno: 415,
      in_app: true,
    },
  ]);
  assert.doesNotMatch(JSON.stringify([calls, out]), /private|secret/);
});

test("rejection values, custom types and unexpected SDK events cannot pass through", () => {
  const { emit, calls } = harness();
  const error = new Error("secret");
  error.name = "User-specific secret";
  emit("unhandledrejection", { reason: error });
  emit("unhandledrejection", { reason: "secret token" });
  emit("unhandledrejection", { reason: new RangeError("secret") });
  assert.equal(calls.length, 2);
  assert.equal(sanitizeError(calls[0]).error_kind, "rejection");
  assert.equal(sanitizeError(calls[1]).$exception_list[0].type, "RangeError");
  assert.doesNotMatch(JSON.stringify([calls, calls.map(sanitizeError)]), /secret/);
  assert.equal(sanitizeError({ $exception_list: [{ type: "Error", value: "secret" }] }), null);
  assert.equal(sanitizeError({ error_kind: "resource", error_asset: "/secret" }), null);
});

test("only same-origin resource failures are reported, without arbitrary paths", () => {
  const { emit, calls, handlers } = harness();
  assert.equal(handlers.get("error").capture, true);
  emit("error", { target: { tagName: "IMG", src: origin + "/private?token" } });
  emit("error", { target: { tagName: "IMG", src: "https://elsewhere.example/private" } });
  emit("error", { target: { tagName: "SCRIPT", src: origin + "/assets/analytics.js?private" } });
  emit("error", {
    target: { tagName: "LINK", rel: "stylesheet", href: origin + "/styles.css?private" },
  });
  assert.deepEqual(
    calls.map((x) => x.error_asset),
    ["image", "/assets/analytics.js", "/styles.css"],
  );
  assert.doesNotMatch(JSON.stringify([calls, calls.map(sanitizeError)]), /private|token/);
});

test("diagnostics have a per-view limit and cleanup removes both listeners", () => {
  const { emit, calls, stop, handlers } = harness();
  for (let lineno = 1; lineno <= 20; lineno++) {
    emit("error", { filename: origin + "/assets/analytics.js", lineno });
  }
  assert.equal(calls.length, 5);
  stop();
  assert.equal(handlers.size, 0);
});

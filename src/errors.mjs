const ERROR_TYPES = new Set([
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "URIError",
  "EvalError",
  "AggregateError",
  "AbortError",
  "NetworkError",
  "SecurityError",
]);
const ASSETS = new Set(["/assets/analytics.js", "/styles.css", "image", "script", "stylesheet"]);
const position = (value) => Number.isSafeInteger(value) && value > 0 && value <= 1_000_000;

// Never pass the thrown value, stack, DOM node or URL to the SDK, even temporarily.
// Rebuild the native exception from a small descriptor in before_send.
export function sanitizeError(properties) {
  const { error_kind: kind, error_type, error_asset, error_line, error_column } = properties ?? {};
  if (!["runtime", "rejection", "resource"].includes(kind)) return null;
  const asset = ASSETS.has(error_asset) ? error_asset : undefined;
  if (kind === "resource" && !asset) return null;
  const type =
    kind === "resource" ? "ResourceLoadError" : ERROR_TYPES.has(error_type) ? error_type : "Error";
  const value =
    kind === "resource"
      ? `Failed to load ${asset}`
      : kind === "rejection"
        ? "Unhandled promise rejection"
        : "Uncaught website error";
  const exception = { type, value, mechanism: { type: kind, handled: false } };
  const group = ["website", kind, type, asset];
  if (kind === "runtime" && asset === "/assets/analytics.js" && position(error_line)) {
    const frame = { platform: "web:javascript", filename: asset, in_app: true, lineno: error_line };
    if (position(error_column)) frame.colno = error_column;
    exception.stacktrace = { type: "raw", frames: [frame] };
    group.push(frame.lineno, frame.colno);
  }
  return {
    error_kind: kind,
    $exception_list: [exception],
    $exception_level: "error",
    $exception_fingerprint: group.filter(Boolean).join(":"),
  };
}

function describe(event, page) {
  const rejection = event.type === "unhandledrejection";
  if (!rejection && event.target !== page) {
    const node = event.target;
    const asset =
      node?.tagName === "IMG"
        ? "image"
        : node?.tagName === "SCRIPT"
          ? "script"
          : node?.tagName === "LINK" && node.rel === "stylesheet"
            ? "stylesheet"
            : null;
    if (!asset) return;
    const url = new URL(node.currentSrc || node.src || node.href);
    if (url.origin !== page.location.origin) return;
    return { error_kind: "resource", error_asset: ASSETS.has(url.pathname) ? url.pathname : asset };
  }
  const source =
    !rejection && event.filename ? new URL(event.filename, page.location.origin) : null;
  if (source && source.origin !== page.location.origin) return;
  const error = rejection ? event.reason : event.error;
  const name = error instanceof Error ? error.name : null;
  const data = {
    error_kind: rejection ? "rejection" : "runtime",
    error_type: ERROR_TYPES.has(name) ? name : "Error",
  };
  if (source?.pathname === "/assets/analytics.js") {
    data.error_asset = source.pathname;
    if (position(event.lineno)) data.error_line = event.lineno;
    if (position(event.colno)) data.error_column = event.colno;
  }
  return data;
}

export function startErrors(report, page = window) {
  const seen = new Set();
  function onError(event) {
    if (seen.size >= 5) return;
    try {
      const data = describe(event, page);
      if (!data) return;
      const key = sanitizeError(data).$exception_fingerprint;
      if (seen.has(key)) return;
      seen.add(key);
      report(data);
    } catch {
      // Untrusted error objects and telemetry failures must not trigger more errors.
    }
  }
  // Resource failures do not bubble, so listen during capture.
  page.addEventListener("error", onError, true);
  page.addEventListener("unhandledrejection", onError);
  return () => {
    page.removeEventListener("error", onError, true);
    page.removeEventListener("unhandledrejection", onError);
    seen.clear();
  };
}

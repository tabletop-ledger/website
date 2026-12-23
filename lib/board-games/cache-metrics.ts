import { waitUntil } from "@vercel/functions";

interface Metric {
  operation: "search" | "expansions";
  outcome: "hit" | "miss" | "read_error" | "write_error";
}

const capture = async (
  metric: Metric,
  token: string,
  send: typeof fetch,
): Promise<void> => {
  try {
    const response = await send("https://us.i.posthog.com/i/v0/e/", {
      body: JSON.stringify({
        api_key: token,
        event: "board_game_catalog_cache",
        properties: {
          $geoip_disable: true,
          $process_person_profile: false,
          distinct_id: "tabletop-ledger-catalog-api",
          operation: metric.operation,
          outcome: metric.outcome,
          service: "tabletop-ledger-catalog-api",
        },
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(1000),
    });
    await response.body?.cancel();
  } catch {
    // Operational telemetry must not affect the catalog response.
  }
};

export const reportCacheMetric = (
  metric: Metric,
  {
    token = process.env.LEDGER_CACHE_POSTHOG_PROJECT_TOKEN,
    send = fetch,
    schedule = waitUntil,
  }: {
    token?: string;
    send?: typeof fetch;
    schedule?: typeof waitUntil;
  } = {},
): void => {
  const key = token?.trim();
  if (!key || !/^phc_[a-zA-Z0-9_-]+$/u.test(key)) return;
  try {
    schedule(capture(metric, key, send));
  } catch {
    // A missing runtime scheduler does not fail the request.
  }
};

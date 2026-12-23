import {
  type AppCheckConfig,
  verifiedApp,
} from "../../lib/board-games/app-check.js";
import {
  CatalogError,
  catalogLookup,
  parseCatalogRequest,
} from "../../lib/board-games/catalog.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { cachedCatalogLookup } from "../../lib/board-games/cache.js";
import { reportCacheMetric } from "../../lib/board-games/cache-metrics.js";

const config = (): (AppCheckConfig & { key: string }) | undefined => {
  const key = process.env.BGDB_API_KEY?.trim();
  const project = process.env.LEDGER_FIREBASE_PROJECT_NUMBER?.trim();
  const app = process.env.LEDGER_FIREBASE_APP_ID?.trim();
  const previewApp = process.env.LEDGER_PREVIEW_FIREBASE_APP_ID?.trim();
  const appId = /^1:(?<project>\d+):ios:[0-9a-fA-F]+$/u;
  if (
    !key ||
    !project ||
    !/^\d+$/u.test(project) ||
    !app ||
    appId.exec(app)?.groups?.project !== project ||
    (previewApp &&
      (previewApp === app ||
        appId.exec(previewApp)?.groups?.project !== project))
  ) {
    return undefined;
  }
  return { apps: previewApp ? [app, previewApp] : [app], key, project };
};

const auth = async (
  req: VercelRequest,
  settings: AppCheckConfig,
): Promise<boolean> => {
  const token = req.headers["x-firebase-appcheck"];
  return (
    typeof token === "string" &&
    token.length <= 4096 &&
    (await verifiedApp(token, settings))
  );
};

const outcome = (
  operation: string,
  code: string,
  upstreamStatus?: number,
): void => {
  // One record per attempted provider lookup, with no request payload or identifiers.
  // eslint-disable-next-line no-console
  console.info(
    JSON.stringify({
      code,
      event: "board_game_provider_request",
      operation,
      provider: "bgdb",
      upstreamStatus,
    }),
  );
};

const respond = (res: VercelResponse, status: number, code: string): void => {
  res.status(status).json({ error: { code } });
};

const lookup = async (
  res: VercelResponse,
  body: NonNullable<ReturnType<typeof parseCatalogRequest>>,
  key: string,
): Promise<void> => {
  try {
    const result = await cachedCatalogLookup(body, key, {
      load: async () => {
        const providerResult = await catalogLookup(body, key);
        outcome(body.operation, "ok");
        return providerResult;
      },
      report: (code) => {
        reportCacheMetric({ operation: body.operation, outcome: code });
        // eslint-disable-next-line no-console
        console.info(
          JSON.stringify({
            code,
            event: "board_game_catalog_cache",
            operation: body.operation,
          }),
        );
      },
    });
    res.status(200).json(result);
  } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    outcome(body.operation, error.code, error.provider.status);
    if (error.provider.retryAfter)
      res.setHeader("Retry-After", error.provider.retryAfter.toString());
    respond(res, error.status, error.code);
  }
};

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    respond(res, 405, "method_not_allowed");
    return;
  }
  const settings = config();
  if (!settings) {
    respond(res, 503, "catalog_not_configured");
    return;
  }
  if (!(await auth(req, settings))) {
    respond(res, 401, "app_not_verified");
    return;
  }
  const body =
    req.headers["content-type"]?.split(";")[0] === "application/json"
      ? parseCatalogRequest(req.body)
      : undefined;
  if (!body) {
    respond(res, 400, "invalid_request");
    return;
  }
  await lookup(res, body, settings.key);
}

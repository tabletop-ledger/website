import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose";

const appCheckKeys = createRemoteJWKSet(
  new URL("https://firebaseappcheck.googleapis.com/v1/jwks"),
  { cacheMaxAge: 60 * 60 * 1000, timeoutDuration: 2500 },
);

export interface AppCheckConfig {
  project: string;
  apps: readonly string[];
}

export const verifiedApp = async (
  token: string,
  config: AppCheckConfig,
  key: JWTVerifyGetKey = appCheckKeys,
): Promise<boolean> => {
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["RS256"],
      audience: `projects/${config.project}`,
      issuer: `https://firebaseappcheck.googleapis.com/${config.project}`,
      requiredClaims: ["exp", "sub"],
      typ: "JWT",
    });
    return typeof payload.sub === "string" && config.apps.includes(payload.sub);
  } catch {
    return false;
  }
};

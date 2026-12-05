import "server-only";

import { createHmac, createSecretKey, type KeyObject } from "node:crypto";
import { decodeMobileSecret } from "./credentials";

type MobileRateLimitScope = "source" | "challenge" | "session" | "account";

export function readMobileRateLimitSecret(
  env: Readonly<Record<string, string | undefined>> = process.env,
): KeyObject | null {
  const bytes = decodeMobileSecret(env.MOBILE_RATE_LIMIT_KEY_SECRET);
  return bytes ? createSecretKey(bytes) : null;
}

export function deriveMobileRateLimitKey(
  secret: KeyObject,
  policy: string,
  scope: MobileRateLimitScope,
  identity: string,
): Buffer<ArrayBuffer> {
  return createHmac("sha256", secret)
    .update(`cashcontour:mobile:rate-limit:v1\0${scope}\0${policy}\0`, "utf8")
    .update(identity, "utf8")
    .digest();
}

import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";

const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

type TurnstileResponse = {
  success: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

export function hashPrivateValue(value: string) {
  const hashSecret = process.env.WAITLIST_HASH_SECRET;

  if (!hashSecret) {
    throw new Error("WAITLIST_HASH_SECRET is not configured.");
  }

  return createHmac("sha256", hashSecret).update(value).digest("hex");
}

export function getRequestIp(request: Request) {
  const headerNames = process.env.VERCEL
    ? ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"]
    : [
        "x-forwarded-for",
        "x-real-ip",
        "cf-connecting-ip",
        "x-nf-client-connection-ip",
      ];

  for (const headerName of headerNames) {
    const candidate = request.headers
      .get(headerName)
      ?.split(",")[0]
      ?.trim()
      .replace(/^\[|\]$/g, "")
      .split("%")[0];

    if (candidate && isIP(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function getIpNetworkIdentity(ipAddress: string | null) {
  if (!ipAddress) {
    return null;
  }

  const address = ipAddress.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const ipVersion = isIP(address);

  if (ipVersion === 4) {
    const octets = address.split(".");
    return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
  }

  if (ipVersion !== 6) {
    return null;
  }

  const [head = "", tail = ""] = address.split("::");
  const headSegments = head ? head.split(":") : [];
  const tailSegments = tail ? tail.split(":") : [];
  const missingSegments = Math.max(8 - headSegments.length - tailSegments.length, 0);
  const expandedSegments = [
    ...headSegments,
    ...Array.from({ length: missingSegments }, () => "0"),
    ...tailSegments,
  ].map((segment) => segment.padStart(4, "0"));

  return `${expandedSegments.slice(0, 4).join(":")}::/64`;
}

export async function verifyTurnstileToken(token: string, remoteIp: string | null) {
  if (!token || token.length > 2_048) {
    return {
      success: false,
      reason: "invalid_token_format",
    };
  }

  const configuredSecret = process.env.TURNSTILE_SECRET_KEY;
  const secret =
    configuredSecret ??
    (process.env.NODE_ENV === "production" ? null : TURNSTILE_TEST_SECRET);

  if (!secret) {
    throw new Error("TURNSTILE_SECRET_KEY is not configured.");
  }

  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        response: token,
        remoteip: remoteIp,
        idempotency_key: randomUUID(),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    },
  );

  if (!response.ok) {
    throw new Error("Turnstile verification request failed.");
  }

  const result = (await response.json()) as TurnstileResponse;
  const usingTestSecret = secret === TURNSTILE_TEST_SECRET;
  const actionMatches = usingTestSecret || result.action === "waitlist_join";
  const allowedHostnames = (process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? "")
    .split(",")
    .map((hostname) => hostname.trim().toLowerCase())
    .filter(Boolean);
  const hostnameMatches =
    usingTestSecret ||
    allowedHostnames.length === 0 ||
    (result.hostname
      ? allowedHostnames.includes(result.hostname.toLowerCase())
      : false);

  return {
    success: result.success && actionMatches && hostnameMatches,
    reason: result.success
      ? actionMatches
        ? hostnameMatches
          ? null
          : "hostname_mismatch"
        : "action_mismatch"
      : result["error-codes"]?.join(",") || "challenge_failed",
  };
}

export function looksObviouslyFakePhone(nationalNumber: string) {
  const digits = nationalNumber.replace(/\D/g, "");

  return (
    /^(\d)\1{6,}$/.test(digits) ||
    /(\d)\1{6,}$/.test(digits) ||
    digits.includes("01234567") ||
    digits.includes("12345678") ||
    digits.includes("23456789") ||
    digits.includes("98765432") ||
    digits.includes("87654321")
  );
}

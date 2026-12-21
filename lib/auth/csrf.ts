export function verifySameOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  const hostHeader = request.headers.get("host");
  const forwardedHost = request.headers.get("x-forwarded-host");

  const allowedOrigins = new Set<string>();
  for (const host of [hostHeader, forwardedHost]) {
    if (!host) continue;
    const cleanHost = host.split(",")[0].trim();
    if (!cleanHost) continue;
    allowedOrigins.add(`http://${cleanHost}`);
    allowedOrigins.add(`https://${cleanHost}`);
  }
  for (const rawUrl of [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ]) {
    if (!rawUrl) continue;
    try {
      allowedOrigins.add(new URL(rawUrl).origin);
    } catch {
      // Ignore malformed URLs
    }
  }

  if (originHeader) {
    return allowedOrigins.has(originHeader);
  }

  if (refererHeader) {
    try {
      return allowedOrigins.has(new URL(refererHeader).origin);
    } catch {
      return false;
    }
  }

  // Non-browser API requests (e.g. curl/integration tests) omit both Origin and Referer.
  // Browsers always attach Origin on cross-site state-changing requests.
  return true;
}

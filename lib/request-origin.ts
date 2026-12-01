// Next may normalize a loopback address, or receive an internal URL behind
// the deployment proxy. The Host header must agree with the configured public
// site before accepting its origin. Never trust a forwarded host on its own.
export function requestSite(request: Request): URL | null {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (!host || host === url.host) return url;
  try {
    const configured = process.env.NEXTAUTH_URL && new URL(process.env.NEXTAUTH_URL);
    if (configured && host === configured.host && (configured.protocol === "https:" || isLoopback(configured.hostname))) return configured;
    if (isLoopback(url.hostname)) {
      const local = new URL(url.protocol + "//" + host);
      if (local.host === host && local.port === url.port && isLoopback(local.hostname)) return local;
    }
  } catch { /* An invalid origin cannot authorize a request. */ }
  return null;
}
function isLoopback(hostname: string) { return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"; }
export function sameRequestOrigin(request: Request) {
  const site = requestSite(request);
  return !!site && request.headers.get("origin") === site.origin;
}

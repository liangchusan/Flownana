import { DEFAULT_LOCALE, localizedRoute, localizePath } from "./locales.ts";

function checkoutReturnTarget(baseUrl: string, returnTo: unknown) {
  if (typeof returnTo !== "string" || returnTo.length > 1024 ||
    !returnTo.startsWith("/") || returnTo.startsWith("//") ||
      /[\\\r\n\0]/.test(returnTo) || returnTo.includes("#")) return null;
  try {
    const origin = new URL(baseUrl).origin;
    const target = new URL(returnTo, origin);
    return target.origin === origin && !target.pathname.startsWith("/api/") ? target : null;
  } catch { return null; }
}

/** Keep Checkout cancellation on the page that opened Pricing, without an open redirect. */
export function checkoutCancelUrl(baseUrl: string, returnTo: unknown): string {
  const target = checkoutReturnTarget(baseUrl, returnTo);
  if (!target) return `${baseUrl}/pricing`;
  for (const key of ["checkout", "upgrade", "session_id", "from", "to", "payable", "credit", "currency"])
    target.searchParams.delete(key);
  return `${target.origin}${target.pathname}${target.search}#pricing`;
}

export function checkoutBillingUrl(baseUrl: string, returnTo: unknown): string {
  const target = checkoutReturnTarget(baseUrl, returnTo);
  const locale = target ? localizedRoute(target.pathname)?.locale ?? DEFAULT_LOCALE : DEFAULT_LOCALE;
  return `${baseUrl}${localizePath("/account/billing", locale)}`;
}

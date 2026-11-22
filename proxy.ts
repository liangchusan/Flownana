import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_HEADER, homepageLocale, localizedRoute } from "@/lib/locales";

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const route = localizedRoute(url.pathname);
  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, route?.locale ?? DEFAULT_LOCALE);

  // next.config.js rewrites the allowlisted locale paths within the same app.
  if (url.pathname !== "/") return NextResponse.next({ request: { headers } });

  // In-app navigation should stay in the current language. Only the generic homepage negotiates.
  const externalEntry = request.headers.get("sec-fetch-site") !== "same-origin";
  const language = externalEntry
    ? homepageLocale(request.cookies.get(LOCALE_COOKIE)?.value, headers.get("x-vercel-ip-country"))
    : DEFAULT_LOCALE;
  if (language !== DEFAULT_LOCALE) url.pathname = `/${language}`;
  const response = language === DEFAULT_LOCALE
    ? NextResponse.next({ request: { headers } })
    : NextResponse.redirect(url, 307);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next(?:/|$)|.*\\.[^/]+$).*)"],
};

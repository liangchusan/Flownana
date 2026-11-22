import routes from "./localization-routes.json" with { type: "json" };

export type Locale = keyof typeof routes.prefixes;
export const LOCALES = Object.keys(routes.prefixes) as Locale[];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "flownana_locale";
export const LOCALE_HEADER = "x-flownana-locale";

const LOCALIZED_PAGES = new Set(routes.pages);

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

export function homepageLocale(preference: unknown, country: string | null): Locale {
  if (isLocale(preference)) return preference;
  switch (country?.trim().toUpperCase()) {
    case "JP": return "ja";
    case "KR": return "ko";
    case "TW": return "zh-TW";
    default: return DEFAULT_LOCALE;
  }
}

export function localizedRoute(pathname: string) {
  const firstSlash = pathname.indexOf("/", 1);
  const prefix = pathname.slice(1, firstSlash < 0 ? undefined : firstSlash);
  if (!isLocale(prefix) || prefix === DEFAULT_LOCALE) return null;
  const path = firstSlash < 0 ? "/" : pathname.slice(firstSlash);
  return LOCALIZED_PAGES.has(path) ? { locale: prefix, path } : null;
}

export function localizePath(href: string, locale: Locale) {
  const boundary = href.search(/[?#]/);
  const path = boundary < 0 ? href : href.slice(0, boundary);
  const base = localizedRoute(path)?.path ?? path;
  if (!LOCALIZED_PAGES.has(base)) return href;
  const suffix = boundary < 0 ? "" : href.slice(boundary);
  return `${locale === DEFAULT_LOCALE ? base : `${routes.prefixes[locale]}${base === "/" ? "" : base}`}${suffix}`;
}

export function hasLocalizedPage(path: string) {
  return LOCALIZED_PAGES.has(path) || localizedRoute(path) !== null;
}

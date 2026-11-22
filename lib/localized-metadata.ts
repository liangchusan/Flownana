import type { Metadata } from "next";
import { headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALES, LOCALE_HEADER, isLocale, localizePath, type Locale } from "@/lib/locales";
import { workspacePageCopy } from "@/lib/workspace-page-copy";

export async function requestLocale(): Promise<Locale> {
  const locale = (await headers()).get(LOCALE_HEADER);
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

export async function workspaceMetadata(path: "/" | "/image" | "/video"): Promise<Metadata> {
  const locale = await requestLocale();
  return {
    ...workspacePageCopy(path, locale),
    alternates: {
      canonical: localizePath(path, locale),
      languages: { ...Object.fromEntries(LOCALES.map((language) => [language, localizePath(path, language)])), "x-default": path },
    },
  };
}

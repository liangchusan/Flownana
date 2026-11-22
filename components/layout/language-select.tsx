"use client";

import { Languages } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, hasLocalizedPage, isLocale, localizePath } from "@/lib/locales";
import { useLocale, useTranslation } from "./locale-provider";

const LABELS = { en: "English", ja: "日本語", ko: "한국어", "zh-TW": "繁體中文" };

export function LanguageSelect({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslation();

  function changeLanguage(value: string) {
    if (!isLocale(value)) return;
    document.cookie = `${LOCALE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    const { pathname, search, hash } = window.location;
    if (!hasLocalizedPage(pathname)) {
      router.push(localizePath("/", value));
      return;
    }
    // The same workspace is already mounted. Keep its draft, uploads and pollers alive.
    window.history.pushState(null, "", localizePath(`${pathname}${search}${hash}`, value));
  }

  return (
    <label title={t("Language")} className={`relative flex min-h-11 items-center gap-2 rounded-ui px-3 text-sm text-muted-foreground transition-all duration-300 hover:bg-background hover:text-foreground focus-within:ring-2 focus-within:ring-ring ${compact ? "lg:justify-center lg:px-0" : ""}`}>
      <Languages aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span aria-hidden="true" lang={locale} className={compact ? "lg:sr-only" : undefined}>{LABELS[locale]}</span>
      <select aria-label={t("Language")} value={locale} className="absolute inset-0 h-full w-full cursor-pointer rounded-ui opacity-0" onChange={(event) => changeLanguage(event.target.value)}>
        {LOCALES.map((language) => <option key={language} value={language} lang={language}>{LABELS[language]}</option>)}
      </select>
      {!hasLocalizedPage(pathname) && <span className="sr-only">{t("Changing language opens the home page.")}</span>}
    </label>
  );
}

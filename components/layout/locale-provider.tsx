"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DEFAULT_LOCALE, localizedRoute, type Locale } from "@/lib/locales";
import { messageTranslator } from "@/lib/locale-messages";
import { workspacePageCopy } from "@/lib/workspace-page-copy";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);
const subscribe = () => () => {};

export function LocaleProvider({ initialLocale, children }: { initialLocale: Locale; children: React.ReactNode }) {
  const pathname = usePathname();
  // Next.js renders a rewrite's destination on the server. Use the server's locale
  // for initial hydration and then follow the displayed URL, including popstate.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const route = localizedRoute(pathname);
  const locale = hydrated ? route?.locale ?? DEFAULT_LOCALE : initialLocale;
  const path = route?.path ?? pathname;
  useEffect(() => {
    document.documentElement.lang = locale;
    const copy = workspacePageCopy(path, locale);
    if (copy) document.title = copy.title;
    if (path === "/account/billing") document.title = `${messageTranslator(locale)("Billing")} | Flownana`;
  }, [path, locale]);
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function useTranslation() {
  const locale = useLocale();
  return useMemo(() => messageTranslator(locale), [locale]);
}

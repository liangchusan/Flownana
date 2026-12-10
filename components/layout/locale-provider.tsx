"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DEFAULT_LOCALE, localizedRoute, type Locale } from "@/lib/locales";
import { createTranslator, type Translate } from "@/lib/locale-format";
import { loadLocaleDictionary } from "@/lib/locale-messages-client";
import { workspacePageCopy } from "@/lib/workspace-page-copy";

type LocaleContextValue = {
  locale: Locale;
  translator: Translate;
};

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  translator: createTranslator(),
});
const subscribe = () => () => {};

export function LocaleProvider({
  initialLocale,
  initialMessages,
  children,
}: {
  initialLocale: Locale;
  initialMessages?: Record<string, string>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Next.js renders a rewrite's destination on the server. Use the server's locale
  // for initial hydration and then follow the displayed URL, including popstate.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const route = localizedRoute(pathname);
  const locale = hydrated ? route?.locale ?? DEFAULT_LOCALE : initialLocale;
  const path = route?.path ?? pathname;
  const [dictionaries, setDictionaries] = useState<Partial<Record<Locale, Record<string, string> | undefined>>>(() => ({
    [initialLocale]: initialMessages,
  }));
  const loadedLocales = useRef<Set<Locale>>(new Set(["en", initialLocale]));

  useEffect(() => {
    if (loadedLocales.current.has(locale)) return;
    let cancelled = false;
    void loadLocaleDictionary(locale)
      .then((dictionary) => {
        if (cancelled) return;
        loadedLocales.current.add(locale);
        setDictionaries((current) => ({ ...current, [locale]: dictionary }));
      })
      .catch(() => { /* Fall back to English strings if dynamic chunk fails. */ });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const translator = useMemo(
    () => createTranslator(dictionaries[locale]),
    [dictionaries, locale]
  );

  useEffect(() => {
    document.documentElement.lang = locale;
    const copy = workspacePageCopy(path, locale);
    if (copy) document.title = copy.title;
    if (path === "/account/billing") document.title = `${translator("Billing")} | Flownana`;
  }, [path, locale, translator]);

  const value = useMemo(() => ({ locale, translator }), [locale, translator]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext).locale;
}

export function useTranslation() {
  return useContext(LocaleContext).translator;
}

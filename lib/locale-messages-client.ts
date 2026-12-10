import type { Locale } from "./locales";

export async function loadLocaleDictionary(
  locale: Locale
): Promise<Record<string, string> | undefined> {
  if (locale === "ja") return (await import("./messages/ja.json")).default;
  if (locale === "ko") return (await import("./messages/ko.json")).default;
  if (locale === "zh-TW") return (await import("./messages/zh-TW.json")).default;
  return undefined;
}

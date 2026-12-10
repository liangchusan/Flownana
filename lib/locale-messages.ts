import type { Locale } from "./locales.ts";
import { createTranslator, translateGenerationMessage, type Translate } from "./locale-format.ts";
import japanese from "./messages/ja.json";
import korean from "./messages/ko.json";
import traditionalChinese from "./messages/zh-TW.json";

const messages: Record<Exclude<Locale, "en">, Record<string, string>> = {
  ja: japanese,
  ko: korean,
  "zh-TW": traditionalChinese,
};

export { createTranslator, translateGenerationMessage, type Translate };

export function getLocaleDictionary(locale: Locale): Record<string, string> | undefined {
  return locale === "en" ? undefined : messages[locale];
}

export function messageTranslator(locale: Locale): Translate {
  return createTranslator(getLocaleDictionary(locale));
}

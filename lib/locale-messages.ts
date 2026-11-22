import type { Locale } from "./locales.ts";
import { interpolateMessage, type Translate } from "./locale-format.ts";
import japanese from "./messages/ja.json";
import korean from "./messages/ko.json";
import traditionalChinese from "./messages/zh-TW.json";

const messages: Record<Exclude<Locale, "en">, Record<string, string>> = {
  ja: japanese,
  ko: korean,
  "zh-TW": traditionalChinese,
};

export type { Translate } from "./locale-format.ts";

export function messageTranslator(locale: Locale): Translate {
  const dictionary = locale === "en" ? undefined : messages[locale];
  return (message, values) => interpolateMessage(dictionary && Object.hasOwn(dictionary, message) ? dictionary[message] : message, values);
}

export function translateGenerationMessage(t: Translate, message: string) {
  for (const outcome of ["Your credits were returned automatically.", "Your credits could not be returned automatically."]) {
    if (message.endsWith(` ${outcome}`)) return `${t(message.slice(0, -(outcome.length + 1)))} ${t(outcome)}`;
  }
  return t(message);
}

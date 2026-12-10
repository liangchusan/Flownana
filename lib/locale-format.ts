export type Translate = (message: string, values?: Record<string, string | number>) => string;

export const interpolateMessage: Translate = (message, values) =>
  values ? message.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match)) : message;

export function createTranslator(dictionary?: Record<string, string>): Translate {
  return (message, values) =>
    interpolateMessage(
      dictionary && Object.hasOwn(dictionary, message) ? dictionary[message] : message,
      values
    );
}

export function translateGenerationMessage(t: Translate, message: string) {
  for (const outcome of ["Your credits were returned automatically.", "Your credits could not be returned automatically."]) {
    if (message.endsWith(` ${outcome}`)) return `${t(message.slice(0, -(outcome.length + 1)))} ${t(outcome)}`;
  }
  return t(message);
}

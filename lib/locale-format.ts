export type Translate = (message: string, values?: Record<string, string | number>) => string;

export const interpolateMessage: Translate = (message, values) =>
  values ? message.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match)) : message;

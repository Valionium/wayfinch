export type Translate = (text: string, ...values: (string | number)[]) => string;

export const fillText: Translate = (text, ...values) =>
  values.length ? text.replace(/%([1-9])/g, (_, i) => String(values[Number(i) - 1] ?? '')) : text;

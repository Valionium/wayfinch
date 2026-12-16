/** Reads either a point or a comma as the decimal separator in a form field. */
export function parseDecimal(text: string, signed = false): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !(signed ? /^-?(\d*\.?\d+|\d+\.)$/ : /^(\d*\.?\d+|\d+\.)$/).test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

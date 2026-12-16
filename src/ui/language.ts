import { signal } from '@preact/signals';

export const LANGUAGE_KEY = 'copilot:language:v1';
export type AppLanguage = 'en' | 'de';
export type Translate = (text: string, ...values: (string | number)[]) => string;
type GermanTripText = {
  say: Translate;
  details: (pace: string, speed: number, stay: string, start: string, date: string | null | undefined, nights: number | null) => string;
};
export const germanTripText = signal<GermanTripText | null>(null);

export const fillText: Translate = (text, ...values) =>
  values.length ? text.replace(/%([1-9])/g, (_, i) => String(values[Number(i) - 1] ?? '')) : text;

function savedLanguage(): AppLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === 'de' ? 'de' : 'en'; }
  catch { return 'en'; }
}

export const language = signal<AppLanguage>(savedLanguage());
if (typeof window !== 'undefined') window.addEventListener('copilot:deleted', () => { language.value = 'en'; });

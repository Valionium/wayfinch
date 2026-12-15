import { signal } from '@preact/signals';

export const LANGUAGE_KEY = 'copilot:language:v1';
export type AppLanguage = 'en' | 'de';

function savedLanguage(): AppLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === 'de' ? 'de' : 'en'; }
  catch { return 'en'; }
}

export const language = signal<AppLanguage>(savedLanguage());
if (typeof window !== 'undefined') window.addEventListener('copilot:deleted', () => { language.value = 'en'; });

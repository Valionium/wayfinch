import { signal } from '@preact/signals';

const key = 'wf:finch:1';
export const access = signal('');
try { access.value = sessionStorage.getItem(key) ?? ''; } catch { /* Off by default. */ }
export function remember(value: '' | 'on' | 'hints') {
  access.value = value;
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch { /* Still usable until reload. */ }
}

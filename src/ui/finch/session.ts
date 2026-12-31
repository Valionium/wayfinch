import { signal } from '@preact/signals';

const key = 'wf:finch:1';
const choices = 'wf:finch:topics';
export const access = signal('');
const defaults = ['weather', 'daylight', 'water', 'food', 'gear', 'offline'];
export const topics = signal(defaults);
export const planning = signal(false);
export const quiet = signal('');
try {
  access.value = sessionStorage.getItem(key) ?? '';
  const saved = sessionStorage.getItem(choices);
  if (saved !== null) {
    topics.value = defaults.filter(t => saved.split(' ').includes(t));
    planning.value = access.value === 'hints';
  } else if (access.value === 'hints') topics.value = defaults.slice(0, 4);
} catch { /* Off by default. */ }
function choose() {
  if (access.value !== 'hints') return;
  planning.value = true;
  try { sessionStorage.setItem(choices, topics.value.join(' ')); } catch { /* Tab memory only. */ }
}
export function toggle(topic: string) {
  const a = topics.value;
  topics.value = a.includes(topic) ? a.filter(t => t !== topic) : [...a, topic];
  choose();
}
export function remember(value: '' | 'on' | 'hints') {
  access.value = value;
  if (value === 'hints') choose();
  else {
    quiet.value = '';
    planning.value = false;
    if (!value) topics.value = defaults;
  }
  try {
    if (value) sessionStorage.setItem(key, value);
    else {
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(choices);
    }
  } catch { /* Still usable until reload. */ }
}

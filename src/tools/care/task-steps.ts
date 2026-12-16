import { CARE_TASK_INDEX, ROAD_CARD_INDEX } from '../../core/wording/en-care.ts';

const url = Object.values(import.meta.glob('../../core/wording/en-care-steps.json', { query: '?url', import: 'default', eager: true }))[0] as string;

let held: Record<string, unknown> | null = null;
let notes: Record<string, string> | null = null;
let pending: Promise<void> | null = null;

export function cachedCareSteps(id: string): string[] | null {
  const steps = held?.[id];
  return Array.isArray(steps) ? steps : null;
}
export const cachedCareNote = (id: string): string | null => notes?.[id] ?? null;

export async function loadCareSteps(id: string): Promise<string[] | null> {
  if (!held) {
    pending ??= fetch(url).then(async (response) => {
      if (!response.ok) return;
      const raw: unknown = await response.json();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const data = raw as Record<string, unknown>;
      const closing = data.notes;
      if (!closing || typeof closing !== 'object' || Array.isArray(closing)
        || Object.values(closing).some((text) => typeof text !== 'string' || !text.trim())) return;
      if ([...CARE_TASK_INDEX, ...ROAD_CARD_INDEX].every(({ id: key }) => {
        const words = data[key];
        return Object.hasOwn(data, key) && Array.isArray(words) && words.length > 0
          && words.every((word) => typeof word === 'string' && word.trim() !== '');
      })) {
        held = data;
        notes = closing as Record<string, string>;
      }
    }).catch(() => undefined).finally(() => { pending = null; });
    await pending;
  }
  return cachedCareSteps(id);
}

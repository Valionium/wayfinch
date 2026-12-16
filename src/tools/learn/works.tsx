// How it works (design of 14 November 2026, "How a bike works"): the learn page's third way in, a chunk of its own loaded on the first
// press of its switch (ui.tsx). The Topic drop-down, and under the drawing the step: "Step n of N: <topic>", its words, a line when the
// bike shown lacks the step's own part, its parts as buttons, Back and Next. ui.tsx keeps the topic and the step, and marks the parts.
import type { Ref } from 'preact';
import { signal } from '@preact/signals';
import type { LocalizedWords, Translate } from '../../ui/language.ts';
import { missingOf, stepMarked, TOPICS, WORK_STEPS } from '../../core/parts/works.ts';
import type { WorkTopic } from '../../core/parts/works.ts';
import type { LearnBike, LearnId } from '../../core/parts/learn.ts';
import { KIND_NAMES, LN, nameOf } from '../../core/wording/en-learn.ts';
import { IMMEDIATE_STEPS, LW, TOPIC_NAMES } from '../../core/wording/en-works.ts';

type MechanicalTopic = Exclude<WorkTopic, keyof typeof IMMEDIATE_STEPS>;
const mechanics: readonly MechanicalTopic[] = ['cranks', 'chain', 'gears', 'freehub'];
const url = Object.values(import.meta.glob('../../core/wording/en-works-lessons.json', { query: '?url', import: 'default', eager: true }))[0] as string;
const lessons = signal<Partial<Record<WorkTopic, readonly string[]>>>({});
const lessonFailed = signal(false);
let request: Promise<void> | null = null;

export function loadLessons(): Promise<void> {
  if (lessons.peek().cranks) return Promise.resolve();
  request ??= fetch(url).then(async (response) => {
    if (!response.ok) throw new Error('Failed to load mechanics lessons');
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object') throw new Error('Invalid mechanics lessons');
    const sets = data as Partial<Record<MechanicalTopic, unknown>>;
    for (const topic of mechanics) {
      const steps = sets[topic];
      if (!Array.isArray(steps) || steps.length !== stepCount(topic)
        || steps.some((text) => typeof text !== 'string' || !text.trim())) throw new Error('Invalid mechanics lesson');
    }
    lessons.value = sets as Record<MechanicalTopic, string[]>;
  }).catch(() => { lessonFailed.value = true; }).finally(() => { request = null; });
  lessonFailed.value = false;
  return request;
}

export function stepText(topic: WorkTopic, i: number): string | undefined {
  return topic === 'brakes' || topic === 'pressure' ? IMMEDIATE_STEPS[topic][i] : lessons.value[topic]?.[i];
}

export { stepMarked };
export const stepCount = (topic: WorkTopic): number => WORK_STEPS[topic].length;
export const worksHeading = (topic: WorkTopic, i: number, say: Translate): string =>
  say('Step %1 of %2: %3', i + 1, stepCount(topic), say(TOPIC_NAMES[topic]));

function missingLine(miss: NonNullable<ReturnType<typeof missingOf>>, { lang, say }: LocalizedWords): string {
  return lang === 'en' ? LW.none(miss.part, miss.kind) : say('No %1 on the bike shown: choose %2 in %3.',
    say(nameOf(miss.part)), say(KIND_NAMES[miss.kind]), say(LN.kinds));
}

/** What the page announces for the shown bike, including a part it lacks. */
export function sayStep(bike: LearnBike, topic: WorkTopic, i: number, words: LocalizedWords): string {
  const miss = missingOf(bike, topic, i);
  const text = stepText(topic, i);
  return text ? `${worksHeading(topic, i, words.say)}. ${words.say(text)}${miss ? ' ' + missingLine(miss, words) : ''}` : '';
}

export function TopicPick({ topic, onTopic, say }: { topic: WorkTopic; onTopic: (t: WorkTopic) => void; say: Translate }) {
  return (
    <label class="bl-kind bw-topic">
      <span>{say(LW.topic)}</span>
      <select value={topic} onChange={(e) => onTopic((e.currentTarget as HTMLSelectElement).value as WorkTopic)}>
        {TOPICS.map((t) => <option key={t} value={t}>{say(TOPIC_NAMES[t])}</option>)}
      </select>
    </label>
  );
}

export type StepsProps = {
  bike: LearnBike; topic: WorkTopic; at: number; picked: LearnId | null;
  onPick: (id: LearnId, button: HTMLButtonElement) => void; onTurn: (to: number) => void;
  backRef: Ref<HTMLButtonElement>; nextRef: Ref<HTMLButtonElement>;
  words: LocalizedWords;
};

export function WorksSteps({ bike, topic, at, picked, onPick, onTurn, backRef, nextRef, words }: StepsProps) {
  const { say } = words;
  const text = stepText(topic, at);
  if (!text) return <p class="notice" role="status">{lessonFailed.value ? <>
    {say(LN.worksFailed)} <button type="button" class="btn" onClick={(event) => {
      event.currentTarget.closest('.bl')?.querySelector<HTMLSelectElement>('.bw-topic select')?.focus();
      void loadLessons();
    }}>{say(LN.worksRetry)}</button>
  </> : say('Loading the lesson…')}</p>;
  const last = at === stepCount(topic) - 1;
  const miss = missingOf(bike, topic, at);
  const parts = stepMarked(bike, topic, at);
  return (
    <section class="bl-build bw-works" aria-labelledby="bw-step">
      <progress max={stepCount(topic)} value={at + 1} aria-hidden="true" />
      <h3 id="bw-step" class="bl-step bw-step">
        {say('Step %1 of %2', at + 1, stepCount(topic))}<span class="visually-hidden">: {say(TOPIC_NAMES[topic])}</span>
      </h3>
      <p class="bl-line bw-text">{say(text)}</p>
      {miss ? <p class="muted bw-none">{missingLine(miss, words)}</p> : null}
      {topic === 'pressure' && last ? <p class="bw-tyre"><a href={LW.tyreHref}>{say(LW.tyreLink)}</a></p> : null}
      <div class="bl-steps">
        <button type="button" ref={backRef} class="btn bl-back" disabled={at === 0} onClick={() => onTurn(at - 1)}>{say(LN.back)}</button>
        <button type="button" ref={nextRef} class="btn btn-primary bl-next" onClick={() => onTurn(last ? 0 : at + 1)}>{say(last ? LN.again : LN.next)}</button>
      </div>
      {parts.length ? (
        <ul class="bl-parts" aria-label={say(LN.stepParts)}>
          {parts.map((p) => (
            <li key={p}><button type="button" class="btn bl-part" data-part={p} aria-pressed={p === picked} onClick={(e) => onPick(p, e.currentTarget)}>{say(nameOf(p))}</button></li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

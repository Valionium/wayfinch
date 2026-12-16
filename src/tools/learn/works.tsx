// How it works (design of 14 November 2026, "How a bike works"): the learn page's third way in, a chunk of its own loaded on the first
// press of its switch (ui.tsx). The Topic drop-down, and under the drawing the step: "Step n of N: <topic>", its words, a line when the
// bike shown lacks the step's own part, its parts as buttons, Back and Next. ui.tsx keeps the topic and the step, and marks the parts.
import type { Ref } from 'preact';
import type { LocalizedWords, Translate } from '../../ui/language.ts';
import { missingOf, stepMarked, TOPICS, WORK_STEPS } from '../../core/parts/works.ts';
import type { WorkTopic } from '../../core/parts/works.ts';
import type { LearnBike, LearnId } from '../../core/parts/learn.ts';
import { KIND_NAMES, LN, nameOf } from '../../core/wording/en-learn.ts';
import { LW, TOPIC_NAMES, TOPIC_STEPS } from '../../core/wording/en-works.ts';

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
  return `${worksHeading(topic, i, words.say)}. ${words.say(TOPIC_STEPS[topic][i]!)}${miss ? ' ' + missingLine(miss, words) : ''}`;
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
  const last = at === stepCount(topic) - 1;
  const miss = missingOf(bike, topic, at);
  const parts = stepMarked(bike, topic, at);
  return (
    <section class="bl-build bw-works" aria-labelledby="bw-step">
      <progress max={stepCount(topic)} value={at + 1} aria-hidden="true" />
      <h3 id="bw-step" class="bl-step bw-step">
        {say('Step %1 of %2', at + 1, stepCount(topic))}<span class="visually-hidden">: {say(TOPIC_NAMES[topic])}</span>
      </h3>
      <p class="bl-line bw-text">{say(TOPIC_STEPS[topic][at]!)}</p>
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

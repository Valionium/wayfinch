// How it works (design of 14 November 2026, "How a bike works"): the words of the learn page's third way in, in its own chunk (never the
// first screen's, nor the learn page's). Each topic's steps: what moves, then why, in short plain sentences; nothing that holds on some
// bikes only without saying so, no brand, no pressure figure. Under the banned-words test (tests/unit/core/parts/works.test.ts).
import type { LearnId, LearnKind } from '../parts/learn.ts';
import type { WorkTopic } from '../parts/works.ts';
import { KIND_NAMES, LN, nameOf } from './en-learn.ts';
import mechanicalLessons from './en-works-lessons.json';

export const TOPIC_NAMES: Readonly<Record<WorkTopic, string>> = {
  cranks: 'Cranks and bottom bracket', chain: 'Chain and gear ratio', gears: 'Gears and shifting', freehub: 'Freehub and coasting',
  brakes: 'Brakes', pressure: 'Tyre pressure',
};

const BRAKE_LESSON = [
  'You pull the brake lever. It pulls a steel cable, or on hydraulic brakes it pushes fluid down a hose.',
  'At the wheel, a disc brake\'s caliper squeezes a pad onto each side of the disc. A rim brake squeezes its pads onto the sides of the rim.',
  'The pads rub and slow the wheel, turning your speed into heat. That is why a disc or a rim can be too hot to touch after a long descent.',
  'Mechanical brakes use a cable: it stretches a little over time, and the brake needs adjusting as the pads wear. Hydraulic disc brakes take up the wear by themselves.',
  'Hydraulic brakes are filled with one kind of fluid: mineral oil or DOT fluid. Never mix them or use the wrong one: it damages the seals, and the brake can fail. The brake, its lever or its manual says which.',
];

/** Each topic's steps, one entry per step of WORK_STEPS (works.ts). */
export const IMMEDIATE_STEPS = {
  brakes: BRAKE_LESSON,
  pressure: [
    'The air in the tyre pushes out on it from inside. That pressure holds the tyre in shape and carries you, the bike and its load.',
    'Where the tyre meets the ground, it flattens into a patch. Less air makes the patch bigger: more grip and comfort, as the tyre soaks up bumps.',
    'Too little air, and a bump or an edge can squash the tyre right down onto the rim. That can pinch a tube (two small holes side by side, a snakebite) or dent the rim.',
    'Too much air, and the tyre bounces off small bumps: less grip, less comfort, and often slower on rough ground. Never go above the highest pressure the tyre or the rim allows.',
    'The right pressure depends on the weight the tyre carries, its width and the ground. More weight needs more air, and a wider tyre needs less. The Tyre pressure tool suggests one for your bike.',
  ],
};

export const TOPIC_STEPS: Readonly<Record<WorkTopic, readonly string[]>> = { ...mechanicalLessons, ...IMMEDIATE_STEPS };

export const LW = {
  topic: 'Topic',
  none: (part: LearnId, kind: LearnKind) => `No ${nameOf(part).toLowerCase()} on the bike shown: choose ${KIND_NAMES[kind]} in ${LN.kinds}.`,
  tyreLink: 'Open Tyre pressure',
  tyreHref: '#/tools/tyre',
};

/** "Step n of N: <topic>", as Build-up names its steps. */
export const worksHeading = (topic: WorkTopic, i: number): string => LN.step(i + 1, TOPIC_STEPS[topic].length, TOPIC_NAMES[topic]);
/** What a turn of the steps says politely: the heading, the step's words, and the line for a part the bike shown lacks (review of PR 157, M3). */
export const worksSaid = (topic: WorkTopic, i: number, missing: { part: LearnId; kind: LearnKind } | null = null): string =>
  `${worksHeading(topic, i)}. ${TOPIC_STEPS[topic][i]}${missing ? ` ${LW.none(missing.part, missing.kind)}` : ''}`;

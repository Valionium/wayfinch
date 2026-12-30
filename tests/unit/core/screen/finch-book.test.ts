import { expect, test } from 'vitest';
import { book } from '../../../../src/core/finch/book.ts';
import { CARE_TASKS, ROAD_CARDS } from '../../../../src/core/wording/en-care.ts';
import { TOPIC_STEPS } from '../../../../src/core/wording/en-works.ts';
import parts from '../../../../src/core/wording/en-learn-parts.json';
import locale from '../../../../public/locales/de-gpx.json';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { encode, decode } from '../../../../src/core/finch/catalogue.ts';
import steps from '../../../../src/core/wording/en-care-steps.json';
import descriptions from '../../../../src/core/wording/en-parts.json';

test('[FINCH-KNOW] share the English lookup keys and German translations without changing any answer or alias', () => {
  const shared = [parts, steps, descriptions, locale];
  const row = book.find(item => item.id.startsWith('text-') && !item.en.includes('\n'))!;
  const packed = encode(book, shared);
  expect(packed.includes(row.en)).toBe(false);
  expect(packed.includes(row.de)).toBe(false);
  expect(decode(packed, shared)).toStrictEqual(book);
  expect(() => decode(packed, shared.slice(0, -1))).toThrow();
});

test('[FINCH-KNOW] look up shared instructions without duplicating them in the offline reference', () => {
  const sheets = [parts, steps, descriptions];
  const data = encode(book, sheets);
  expect(data).not.toContain('Roll the bike and squeeze each lever.');
  expect(data).not.toContain('Where you sit. It clamps onto the top of the seatpost');
  expect(decode(data, sheets)).toStrictEqual(book);
  expect(() => decode(data, [])).toThrow();
});

test('[FINCH-KNOW] no loss of workshop warnings in the German version, even where translation is pending', () => {
  for (const row of book.filter(d => d.id.startsWith('care-'))) {
    expect(row.de, row.id).not.toContain('EN ·');
    expect(row.more![1], row.id).not.toContain('EN ·');
  }
  for (const item of ROAD_CARDS) {
    const row = book.find(d => d.id === 'care-' + item.id)!;
    const words: Record<string, string> = { ...locale.tools, ...locale.care };
    for (const line of [item.checkFirst, item.rideOn]) if (line) expect(row.de).toContain(words[line] || line);
  }
});

test('[FINCH-KNOW] professional and equipment-dependent procedures stay in Bike care', () => {
  const hydraulics = appHelp('Bremse entlüften', true, '#/trip');
  expect(hydraulics?.answer).toContain('Werkstatt');
  expect(hydraulics?.more).toBeUndefined();
  expect(hydraulics?.href).toBe('#/tools/care');
  expect(appHelp('Schaltung springt', false, '#/trip')?.more).toBeUndefined();
});

test('[FINCH-KNOW] a question about this screen uses the active editor, without reading its contents', () => {
  for (const [screen, word] of [['battery', 'Akku'], ['journal', 'Reisetagebuch'], ['trip-budget', 'Tagesbudget'],
    ['route-map', 'Streckenkarte'], ['nav-export', 'Navi-Export'], ['meals', 'Mahlzeiten'],
    ['#/tools?learn=gravel', 'Fahrradteile'], ['#/tools/tyre?bike=private', 'Reifendruck']] as const) {
    const result = appHelp('Was kann ich hier tun?', true, screen);
    expect(result?.answer, screen).toContain(word);
    expect(JSON.stringify(result)).not.toContain('private');
  }
});

test('[FINCH-KNOW] retrieve the lesson, component or repair rather than a menu when asking for an explanation', () => {
  for (const [q, id] of [
    ['Wie funktioniert die Kettenschaltung?', 'works-gears'],
    ['Was macht eigentlich das Schaltauge?', 'part-hanger'],
    ['What does a rear derailleur do?', 'part-derailleur'],
    ['Wie funktioniert ein Freilauf?', 'works-freehub'],
    ['Meine Kette ist gerissen, was nun?', 'care-chain-broken'],
    ['Can you explain gear ratios?', 'works-chain'],
    ['Die Scheibenbremse schleift, was kann ich tun?', 'care-brake-rub-disc'],
  ] as const) {
    const doc = book.find(row => row.id === id)!;
    expect(appHelp(q, true, '#/trip')?.answer, q).toContain(doc.de);
    expect(appHelp(q, false, '#/trip')?.answer, q).toContain(doc.en);
  }
});

test('[FINCH-KNOW] all lessons, parts, GPX errors and workshop entries are sourced in both languages', () => {
  const index = new Map(book.map(d => [d.id, d]));
  expect(index.size).toBe(book.length);
  for (const { id, en, de, href } of book) {
    expect(en.trim(), id).not.toBe('');
    expect(de.trim(), id).not.toBe('');
    expect(href, id).toMatch(/^(#\/(trip|ahead|tools|you)|\/tools\/(bags|feedback)\/|\/legal\/)/);
  }
  for (const [id, text] of Object.entries(parts.parts)) expect(index.get('part-' + id)?.en).toContain(text);
  for (const [id, steps] of Object.entries(TOPIC_STEPS)) for (const step of steps)
    expect(index.get('works-' + id)?.en).toContain(step);
  for (const task of [...CARE_TASKS, ...ROAD_CARDS]) {
    const row = index.get('care-' + task.id)!;
    expect(row.href).toBe('#/tools/care');
    for (const step of task.steps) expect(row.more![0]).toContain(step);
    if ('rideOn' in task) expect(row.en).toContain(task.rideOn);
    if ('why' in task && task.why) expect(row.en).toContain(task.why);
  }
  for (const [reason, text] of Object.entries(locale.errors))
    expect(index.get('gpx-' + reason)?.de).toContain(text);
});

// Materialised at build time by screen-words. No imports from the learn,
// maintenance or trip screens are pulled into the browser's Finch module.
import type { LearnId } from '../parts/learn.ts';
import { nameOf } from '../wording/en-learn.ts';
import { TOPIC_NAMES, TOPIC_STEPS } from '../wording/en-works.ts';
import { CARE_TASKS, ROAD_CARDS, WHO_LABEL, CARRY, STEP_VARIANTS } from '../wording/en-care.ts';
import workshopDE from '../wording/de-finch-care.json';
import { FN_TYPES, FN_LOOK, FN_LOOK_LABEL } from '../wording/en-finder.ts';
import { W } from '../wording/en.ts';
import { TK } from '../wording/en-track.ts';
import { RF } from '../wording/en-route-file.ts';
import learn from '../wording/en-learn-parts.json';
import german from '../wording/de-learn.json';
import descriptions from '../wording/en-parts.json';
import locale from '../../../public/locales/de-gpx.json';
import { aliases } from './aliases.ts';
import { reference as explanations } from './reference.ts';

export type Entry = {
  id: string; href: string; en: string; de: string; terms: string;
  // Supplementary material is shown only when explicitly expanded.
  more?: [string, string];
  guided?: boolean;
};
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
const translate = (data: Record<string, string>) => (en: string) => data[en] || en;
const lesson = translate(german.words);
const care = translate({ ...workshopDE, ...locale.tools, ...locale.care });
const finder = translate(locale.finder);
const learnPage = '#/tools?learn';
const workshop = '#/tools/care';

function reference(): Entry[] {
  const rows: Entry[] = [...explanations];
  for (const id of keys(learn.parts)) {
    const name = nameOf(id as LearnId);
    const detail = descriptions.parts[id as keyof typeof descriptions.parts]?.text;
    rows.push({ id: 'part-' + id, href: learnPage, terms: name + '|' + lesson(name),
      en: learn.parts[id], de: german.parts[id],
      ...(detail ? { more: [detail, care(detail)] as [string, string] } : {}) });
  }
  for (const id of keys(learn.build)) rows.push({
    id: 'build-' + id, href: learnPage, terms: 'assembly ' + id.replaceAll('-', ' ') + '|Aufbau ' + lesson(id),
    en: learn.build[id], de: german.build[id],
  });
  for (const id of keys(TOPIC_STEPS)) {
    const name = TOPIC_NAMES[id];
    const steps = TOPIC_STEPS[id];
    rows.push({ id: 'works-' + id, href: learnPage, terms: name + '|' + lesson(name),
      en: steps.join('\n'), de: steps.map(lesson).join('\n') });
  }
  for (const item of [...CARE_TASKS, ...ROAD_CARDS]) {
    const task = 'name' in item;
    const name = task ? item.name : item.problem;
    // Never strip a professional referral, a stop condition or final check.
    const preface = task ? [name, WHO_LABEL[item.who], item.why, item.signs, item.tools] :
      [name, item.checkFirst, item.rideOn, ...item.carry.map(id => CARRY.find(tool => tool.id === id)?.name)];
    const description = preface.filter((s): s is string => !!s);
    const steps = [...item.steps];
    if (task && item.note) steps.push(item.note);
    // Let Bike care apply the actual equipment-specific steps. Generic shop
    // instructions must not be used as a substitute for that decision.
    const guided = !!STEP_VARIANTS[item.id] || (task && (item.critical || item.who === 'shop'));
    if (guided) description.push(...steps.filter(step => /do not ride|never ride|stop riding/i.test(step)));
    const summary = description.map(line => care(line) === line ? 'EN · ' + line : care(line));
    if (guided) {
      description.push('Open Bike care with your bike selected for the relevant checks.');
      summary.push('Öffne die Fahrradpflege mit deinem ausgewählten Fahrrad für die passenden Prüfungen.');
    }
    rows.push({ id: 'care-' + item.id, href: workshop, terms: [name, care(name), ...item.words].join('|'),
      guided,
      en: description.join('\n'), de: summary.join('\n') || name,
      more: [steps.join('\n'), steps.map(s => care(s) === s ? 'EN · ' + s : care(s)).join('\n')] });
  }
  for (const id of keys(FN_LOOK)) {
    const lines = [FN_TYPES[id]];
    for (const key of keys(FN_LOOK[id])) {
      const value = FN_LOOK[id][key];
      if (value) lines.push(FN_LOOK_LABEL[key], value);
    }
    rows.push({ id: 'finder-' + id, href: '#/tools?finder', terms: FN_TYPES[id] + '|' + finder(FN_TYPES[id]),
      en: lines.join('\n'), de: lines.map(finder).join('\n') });
  }
  const refusals = { 'too-large': W.routeGpxTooLarge, 'too-long': TK.routeTrackTooLong, unreadable: W.routeGpxUnreadable,
    'too-many-points': RF.routeGpxTooManyPoints, 'too-many-sections': RF.routeGpxTooManySections };
  for (const id of keys(locale.errors)) rows.push({
    id: 'gpx-' + id, href: '#/trip', terms: 'GPX ' + id.replaceAll('-', ' '),
    en: refusals[id] + ' Keep the original and choose the corrected copy in Trip.',
    de: locale.errors[id] + ' Behalte das Original und wähle unter Tour die korrigierte Kopie aus.',
  });
  // Long, self-contained pieces of the actual UI help. Never turn dynamic
  // status strings, interpolation slots or imperative confirmations into facts.
  for (const [section, href] of Object.entries({
    preparation: '#/trip', overview: '#/trip', details: '#/trip', data: '#/you', tools: '#/tools',
    tyre: '#/tools/tyre', finder: '#/tools?finder', status: '#/ahead',
  })) {
    const messages = locale[section as keyof typeof locale] as Record<string, string>;
    for (const [en, de] of Object.entries(messages)) {
      if (en.length < 45 || !en.endsWith('.') || /%[0-9]|<|https?:|@|cannot be undone|permanently|delete all/i.test(en + de)) continue;
      rows.push({ id: 'text-' + section + '-' + rows.length, href, en, de, terms: '' });
    }
  }
  for (const row of rows) if (aliases[row.id]) row.terms += '|' + aliases[row.id];
  return rows;
}

export const book = reference();

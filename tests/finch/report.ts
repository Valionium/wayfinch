import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Row } from './collect.ts';
import { summary } from './grade.ts';
import { labels } from './labels.ts';
import type { Fixture } from './rules.ts';

type Run = {
  dataset: 'main' | 'control' | 'sample';
  browser: string;
  build: string;
  fixtures: Record<string, Fixture>;
  rows: Row[];
};

function metrics(rows: Row[]) {
  const count = (test: (row: Row) => boolean) => rows.filter(test).length;
  return { ...summary(rows),
    coverage: Math.round(1000 * rows.reduce((v, r) => v + r.coverage, 0) / rows.length) / 10,
    words: Math.round(rows.reduce((v, r) => v + r.text.trim().split(/\s+/).length, 0) / rows.length),
    clarifications: count(r => (r.goal === 'flat' || r.goal === 'rub') && r.verdict === 'pass'),
    unexpectedProposals: count(r => (r.goal !== 'delay' && r.proposal) || !!r.opening?.proposal),
  };
}
export function report(run: Run) {
  const { rows } = run;
  const grouped = (key: 'lang' | 'category' | 'goal' | 'fixture') =>
    Object.fromEntries([...new Set(rows.map(r => r[key]))].map(name => [name, metrics(rows.filter(r => r[key] === name))]));
  const overview = {
    total: metrics(rows), categories: grouped('category'), languages: grouped('lang'),
    scenarios: grouped('fixture'), goals: grouped('goal'),
  };
  const path = resolve('test-results', 'finch-' + run.dataset);
  mkdirSync(path, { recursive: true });
  const json = JSON.stringify({ ...run, overview, labels });
  writeFileSync(resolve(path, 'answers.json'), json + '\n');
  const template = readFileSync(new URL('./viewer.html', import.meta.url), 'utf8');
  writeFileSync(resolve(path, 'index.html'), template.replace('__RESULTS__', () => json.replaceAll('<', '\\u003c')));
  console.table({ ...overview.categories, ...overview.languages, total: overview.total });
  console.log(path);
}

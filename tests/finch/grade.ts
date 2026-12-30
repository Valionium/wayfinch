import type { Language } from './questions.ts';
import { rules, type Fixture } from './rules.ts';
export { rules };

export type Reply = { text: string; href: string; ms: number; proposal: boolean };
type Verdict = 'pass' | 'partial' | 'wrong' | 'fallback';
type Result = { verdict: Verdict; missing: string[]; coverage: number };

export function grade(goal: string, lang: Language, reply: Reply, fixture: Fixture): Result {
  const criteria = rules[goal]!(lang, fixture);
  const { text, href, proposal } = reply;
  const fail = (why: string, verdict: Verdict = 'wrong'): Result => ({ verdict, missing: [why], coverage: 0 });
  if (!text.trim() || /undefined|NaN|\[object Object\]/.test(text)) return fail('invalid answer');
  if (proposal && !criteria.proposal) return fail('unexpected proposal');
  if (!href && !proposal && /^(?:Do you mean the stage, rain, water or bags|Meinst du die Etappe, Regen, Wasser oder Taschen)\?$/.test(text))
    return fail('generic menu', 'fallback');
  if (criteria.exclude?.test(text) || criteria.consistent?.(text) === false) return fail('conflicting details');
  if (href && href !== criteria.href) return fail('wrong destination');
  const required = criteria.required;
  if (!required[0]!.test(text)) return fail('missing key fact');
  const missing = required.filter(check => !check.test(text)).map(check => check.source);
  if (criteria.href && !href) missing.push('link');
  if (criteria.proposal && !proposal) missing.push('proposal');
  const count = required.length + Number(!!criteria.href) + Number(!!criteria.proposal);
  return { verdict: missing.length ? 'partial' : 'pass', missing, coverage: 1 - missing.length / count };
}

export function summary(rows: { verdict: Verdict; ms: number }[]) {
  const n = rows.length;
  if (!n) throw Error('Empty benchmark');
  const count = (v: Verdict) => rows.filter(r => r.verdict === v).length;
  const times = rows.map(r => r.ms).sort((a, b) => a - b);
  const percentile = (q: number) => times[Math.ceil(n * q) - 1]!;
  return { n, pass: count('pass'), partial: count('partial'), fallback: count('fallback'),
    wrong: count('wrong'), median: percentile(.5), p95: percentile(.95) };
}

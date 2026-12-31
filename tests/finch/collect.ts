import { expect, type Page } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, serveRainyWeather, withStore } from '../e2e/helpers.ts';
import type { StoreInPage } from '../e2e/fixtures/store-page.ts';
import { grade, type Reply } from './grade.ts';
import type { Prompt, Language } from './questions.ts';

declare const __store: StoreInPage;

// Run on the page to keep Playwright scheduling and transport out of response
// times. Click the real controls and submit the real form. Never confirm a change.
async function askBatch(button: HTMLElement, batch: Prompt[]) {
  const panel = () => document.querySelector<HTMLDialogElement>('dialog[data-finch]');
  function until(ready: () => boolean) {
    return new Promise<void>((resolve, reject) => {
      const observer = new MutationObserver(check);
      const timer = setTimeout(() => { observer.disconnect(); reject(Error('Finch did not respond')); }, 15000);
      function check() {
        if (!ready()) return;
        observer.disconnect();
        clearTimeout(timer);
        resolve();
      }
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
      check();
    });
  }
  async function ask(question: string): Promise<Reply> {
    const dialog = panel()!;
    const form = dialog.querySelector('form')!;
    const input = form.querySelector('input')!;
    input.value = question;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => !form.querySelector('button')!.disabled);
    const count = dialog.querySelectorAll('[role=log] small').length;
    const start = performance.now();
    form.requestSubmit();
    await until(() => {
      const log = dialog.querySelector('[role=log]')!;
      return log.getAttribute('aria-busy') !== 'true' && log.querySelectorAll('small').length === count + 1;
    });
    const row = dialog.querySelector('[role=log] > div:last-child')!;
    if (row.querySelector('small')?.textContent !== question) throw Error('Stale question ' + question);
    const answer = row.querySelector('p')!;
    if (!answer.getClientRects().length) throw Error('Answer did not render');
    const ms = Math.round((performance.now() - start) * 10) / 10;
    return { text: answer.innerText, ms, href: dialog.querySelector(':scope > a')?.getAttribute('href') ?? '',
      proposal: !!dialog.querySelector(':scope > .finch-options .btn-primary') };
  }
  const results = [];
  for (const q of batch) {
    try {
      button.click();
      await until(() => !!panel()?.open && !!panel()?.querySelector('[role=status] strong'));
      if (panel()!.querySelector('[role=log] small')) throw Error('Previous chat still present');
      const opening = q.previous ? await ask(q.previous) : undefined;
      const reply = await ask(q.question);
      results.push({ q, reply, opening });
      panel()!.close();
      await until(() => !panel());
    } catch (e) {
      throw Error(q.id + ' ' + String(e));
    }
  }
  return results;
}

export async function collect(page: Page, lang: Language, prompts: Prompt[]) {
  await page.clock.setFixedTime(new Date('2026-06-10T07:00:00Z'));
  await page.addInitScript(value => localStorage.setItem('copilot:language:v1', value), lang);
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    const storm = prompts[0]?.goal === 'storm';
    expect(prompts.every(q => q.lang === lang && (q.goal === 'storm') === storm)).toBe(true);
    const requests = storm && await serveRainyWeather(page, Date.parse('2026-06-10T07:00:00Z'));
    const trip = await preparedTrip(page, 'heidelberg-strasbourg', {
      departureDate: '2026-06-10', nights: 1, places: storm, weather: storm,
    });
    if (requests) expect(requests.length).toBeGreaterThan(0);
    const stages = trip.route.stages.map(s => ({
      km: Math.round((s.endKm - s.startKm) * 10) / 10,
      up: Math.round(s.ascentM!), minutes: Math.round(s.ridingHours * 60),
    }));
    expect(stages).toHaveLength(2);
    expect(trip.route.stages.every(s => s.ascentM !== null)).toBe(true);
    const fixture = { first: stages[0]!, second: stages[1]! };
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const external: string[] = [];
    const errors: string[] = [];
    page.on('request', r => { if (new URL(r.url()).origin !== app.origin) external.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await withStore(page);
    expect(await page.evaluate(async () => !!(await __store.readInputs(new Date(), 'readonly'))?.forecast)).toBe(storm);
    const read = () => page.evaluate(async () => JSON.stringify(await __store.readTrip()));
    const before = await read();
    const open = page.getByRole('button', { name: lang === 'de' ? 'Finch fragen' : 'Ask Finch' });
    await open.click();
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: lang === 'de' ? 'Finch einschalten' : 'Enable Finch' }).click();
    await expect(panel).toContainText('km');
    await panel.evaluate(d => (d as HTMLDialogElement).close());
    await expect(panel).toHaveCount(0);
    const rows = [];
    for (let i = 0; i < prompts.length; i += 50) {
      const batch = await open.evaluate(askBatch, prompts.slice(i, i + 50));
      for (const { q, reply, opening } of batch) {
        const first = opening && grade(q.lead!, lang, opening, fixture);
        const result = grade(q.goal, lang, reply, fixture);
        const missedLead = first && first.verdict !== 'pass';
        const verdict = missedLead && result.verdict === 'pass' ? 'partial' as const : result.verdict;
        rows.push({ ...q, ...reply, ...result, verdict, opening, first, finalTurn: result.verdict,
          fixture: storm ? 'storm' : 'route',
          coverage: first ? (first.coverage + result.coverage) / 2 : result.coverage });
      }
      if (rows.length % 250 === 0) console.log(lang, rows.length, 'of', prompts.length);
    }
    expect(await read()).toBe(before);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    return { rows, fixture };
  } finally { await app.close(); }
}

export type Row = Awaited<ReturnType<typeof collect>>['rows'][number];

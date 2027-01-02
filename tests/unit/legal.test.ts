// The legal pages (spec section 10): what they must hold and where they must not reach. The imprint's text is never printed: a
// failing check shows hashes and counts only.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, test } from 'vitest';
import { buildDist } from '../../tools/build.mjs';
import { imprintBlock, sha256, textOf } from '../../tools/build-legal.mjs';
import { LEGAL_PAGES } from '../../src/ui/legal/links.tsx';
import { TL } from '../../src/core/wording/en-tools.ts';
import { Y } from '../../src/core/wording/en-you.ts';

/** jsdom ships no types here (tests/jsdom.d.ts), so the window it returns is typed as a browser window. */
const docOf = (html: string): Document => (new JSDOM(html) as unknown as { window: { document: Document } }).window.document;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const textOfFile = (path: string): string => docOf(read(path)).body.textContent ?? '';
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
/** The imprint's "Art des Angebots" since the owner's ruling of 14 Nov 2026 (sweep 59), the sentence after its bold label. */
const IMPRINT_OFFER = 'Wayfinch ist eine kostenlose, privat betriebene Web-App für Bikepacking. Dazu gehört der Bag planner (früher Load Check), ein Werkzeug zur Planung von Fahrradgepäck. Es werden keine Waren oder Dienstleistungen verkauft.';
const deps = (): Record<string, string> => (JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies;

// Keep the bytes under test, then release the whole temporary build before starting
// jsdom. Leaving it open for the suite can stall cleanup of the dictionary on Windows.
const site = new Map<string, Buffer>();
const builtFile = (...parts: string[]) => {
  const file = join(...parts);
  const bytes = site.get(file);
  if (!bytes) throw new Error(`Missing build output: ${file}`);
  return bytes;
};
const builtText = (...parts: string[]) => builtFile(...parts).toString('utf8');
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wf-legal-'));
  const out = join(dir, 'site');
  try {
    await buildDist({ out, launch: true });
    for (const file of walk(out)) {
      const name = relative(out, file);
      if (name === 'build.json' || /\.(html|css|js)$/.test(name)) site.set(name, readFileSync(file));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}, 120_000);

describe('imprint', () => {
  test('[PRIV-IMPRINT-SAME] the built imprint holds exactly the text of the bag planner block: equal hashes, nothing printed', () => {
    const page = imprintBlock();
    const built = docOf(builtText('legal', 'imprint', 'index.html')).querySelector('[data-imprint]');
    expect(built).not.toBeNull();
    const builtHash = sha256(textOf(built!.innerHTML));
    expect(builtHash === page.hash ? 'same' : `different: ${builtHash} / ${page.hash}`).toBe('same');
    expect(page.text.length).toBeGreaterThan(200);
  });

  test('[PRIV-IMPRINT-SAME] nothing of the block is committed in the legal files: the placeholder says the owner adds the details', () => {
    const { text } = imprintBlock();
    const at = (i: number): number => Math.floor((text.length - 40) * (i / 3));
    const pieces = [0, 1, 2, 3].map((i) => text.slice(at(i), at(i) + 40));
    for (const file of ['public/legal/imprint/index.html', 'public/legal/privacy/index.html', 'public/legal/licences/index.html', 'THIRD_PARTY', 'README.md']) {
      const body = read(file).replace(/\s+/g, ' ');
      pieces.forEach((piece, i) => expect(body.includes(piece), `${file} holds piece ${i} of the block`).toBe(false));
    }
    expect(textOfFile('public/legal/imprint/index.html')).toContain('added by the owner');
  });

  test('[PRIV-IMPRINT-SAME] when the block cannot be taken the step fails with a plain reason, and the launch build fails with it; the off build does not run the step', async () => {
    expect(() => imprintBlock(join(ROOT, 'public', 'manifest.webmanifest'))).toThrow(/imprint:/);
    const source = read('tools/build.mjs');
    expect(source).toMatch(/^ {4}writeImprint\(target\);/m);
    expect(source).not.toMatch(/catch[^}]*writeImprint|writeImprint[^;]*catch/);
    // The launch-off build holds no legal folder and is not asked for an imprint.
    const off = mkdtempSync(join(tmpdir(), 'wf-off-'));
    try {
      await buildDist({ out: off, launch: false });
      expect(readdirSync(off).includes('legal')).toBe(false);
    } finally {
      rmSync(off, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});

describe('the pages are on the site and reachable', () => {
  test('[PRIV-LEGAL-REACH] imprint, privacy and licences are built under /legal/name/, link to each other and back to the app, and You links to all three', () => {
    expect(LEGAL_PAGES.map((p) => p.href)).toEqual(['/legal/imprint/', '/legal/privacy/', '/legal/licences/']);
    for (const page of LEGAL_PAGES) {
      const doc = docOf(builtText(page.href.slice(1), 'index.html'));
      const links = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      expect(links, page.href).toContain('/#/you');
      for (const other of LEGAL_PAGES.filter((p) => p.href !== page.href)) expect(links, `${page.href} to ${other.href}`).toContain(other.href);
      expect(doc.title.length).toBeGreaterThan(5);
    }
  });

  test('[PRIV-LEGAL-OFFLINE] every legal page and its stylesheet is in the worker list, under the address the host serves', () => {
    const build = JSON.parse(builtText('build.json')) as { files: Record<string, string> };
    const listed = Object.keys(build.files);
    for (const path of ['/legal/imprint/', '/legal/privacy/', '/legal/licences/', '/legal/legal.css', '/legal/theme.js']) expect(listed, path).toContain(path);
    // The host redirects *.html to the folder address, so a *.html entry would never be asked for.
    expect(listed.some((p) => p.startsWith('/legal/') && p.endsWith('.html'))).toBe(false);
  });

  // The line that said an AI drafted the texts came off the pages (the owner's ruling of 14 Nov 2026, sweep 59). It was this test's
  // opposite until then; the note for maintainers is kept in docs/rules.md and tools/build-legal.mjs, never on a page.
  test('[LEGAL-NO-AI-LINE] no legal page shows the line that says an AI drafted it, nor its box', () => {
    for (const page of LEGAL_PAGES) {
      for (const html of [builtText(page.href.slice(1), 'index.html'), read(`public${page.href}index.html`)]) {
        const doc = docOf(html);
        expect(doc.body.textContent, page.href).not.toMatch(/Drafted by an AI|Not legal advice/i);
        expect(doc.querySelector('.lg-draft'), page.href).toBeNull();
        expect(doc.querySelector('main')!.firstElementChild!.matches('h1, nav.lg-nav'), page.href).toBe(true);
      }
    }
    expect(read('tools/build-legal.mjs')).not.toContain('class="lg-draft"');
    expect(read('public/legal/legal.css')).not.toContain('.lg-draft');
  });

  // The imprint's "Art des Angebots" names Wayfinch (the owner's ruling of 14 Nov 2026, sweep 59). It is changed in the bag planner's
  // block, so the built imprint and the bag planner's own Impressum say the same (PRIV-IMPRINT-SAME). Only yes or no is shown.
  test('[LEGAL-IMPRINT-WAYFINCH] the imprint\'s Art des Angebots names Wayfinch and its Bag planner (formerly Load Check), in the bag planner\'s block and the built imprint', () => {
    const built = docOf(builtText('legal', 'imprint', 'index.html')).querySelector('[data-imprint]')!;
    for (const [where, text] of [['the bag planner block', imprintBlock().text], ['the built imprint', textOf(built.innerHTML)]] as const) {
      expect(text.includes(`Art des Angebots. ${IMPRINT_OFFER}`) ? 'named' : 'not named', where).toBe('named');
      expect(text.includes('Load Check ist ein') ? 'old sentence' : 'gone', where).toBe('gone');
    }
  });
});

describe('privacy notice', () => {
  const notice = (): string => textOfFile('public/legal/privacy/index.html');
  const hostsIn = (source: string): string[] => [...source.matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]!);

  test('[PRIV-RECIPIENTS] every outside host that src/data can reach, and the data project, is named in the notice, in English and in German', () => {
    const config = JSON.parse(read('build.config.json')) as { dataOrigin: string };
    const hosts = new Set<string>(hostsIn(config.dataOrigin));
    for (const file of walk(join(ROOT, 'src', 'data'))) {
      // A terms address is a link for the owner, not a request.
      const code = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.includes('terms:')).join(' ');
      for (const h of hostsIn(code)) if (h !== 'www.w3.org') hosts.add(h);
    }
    expect(hosts.size).toBeGreaterThanOrEqual(9);
    const doc = docOf(read('public/legal/privacy/index.html'));
    const en = doc.querySelector('#en')!.textContent!;
    const de = doc.querySelector('#de')!.textContent!;
    for (const h of hosts) {
      expect(en.includes(h), `${h} is missing in English`).toBe(true);
      expect(de.includes(h), `${h} is missing in German`).toBe(true);
    }
  });

  test('[PRIV-RECIPIENTS] the notice says what the spec makes it say, in both languages, and nothing of what is not in the first version', () => {
    const doc = docOf(read('public/legal/privacy/index.html'));
    const en = doc.querySelector('#en')!.textContent!.replace(/\s+/g, ' ');
    const de = doc.querySelector('#de')!.textContent!.replace(/\s+/g, ' ');
    expect(en).toContain('The app never sends your position on its own.');
    expect(en).toContain('deleted after 90 days');
    expect(en).toContain('while the app is open');
    expect(en).toContain('never in the background');
    expect(en).toContain("Choosing your bike's colour from a photo: the photo is analysed only on your device. It is not uploaded, not sent to us or anyone else, and not saved.");
    expect(de).toContain('Das Foto wird nur auf deinem Gerät ausgewertet. Es wird nicht hochgeladen, nicht an uns oder andere gesendet und nicht gespeichert.');
    expect(de).toContain('nach 90 Tagen gelöscht');
    expect(de).toContain('nie im Hintergrund');
    for (const word of [/demo trip/i, /readiness/i, /another device/i, /ask box/i, /Demo-Fahrt/i, /Bereitschaftstest/i]) expect(notice()).not.toMatch(word);
  });
});

describe('licences', () => {
  const page = (): string => textOfFile('public/legal/licences/index.html');

  test('[PRIV-LICENCES-ALL] every dependency is on the Licences page and in THIRD_PARTY, with its version', () => {
    const third = read('THIRD_PARTY');
    expect(Object.keys(deps()).length).toBeGreaterThanOrEqual(8);
    for (const [name, version] of Object.entries(deps())) {
      expect(page().includes(name), `${name} on the page`).toBe(true);
      expect(page().includes(version), `${name} ${version} on the page`).toBe(true);
      expect(third.includes(name), `${name} in THIRD_PARTY`).toBe(true);
      expect(third.includes(version), `${name} ${version} in THIRD_PARTY`).toBe(true);
    }
  });

  test('[PRIV-LICENCES-ALL] what npm ls --omit=dev holds below the dependencies (bundled with them) is listed too', () => {
    const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version: string; dev?: boolean; optional?: boolean; peer?: boolean }> };
    const direct = new Set(Object.keys(deps()));
    const shipped = Object.entries(lock.packages).filter(([path, p]) => path.startsWith('node_modules/') && !path.slice(13).includes('node_modules/') && !p.dev && !p.optional && !p.peer);
    const third = read('THIRD_PARTY');
    for (const [path, p] of shipped) {
      const name = path.slice('node_modules/'.length);
      if (name === 'typescript') continue; // a peer of i18next that the build never reads
      expect(page().includes(name) && page().includes(p.version), `${name} ${p.version} on the page`).toBe(true);
      expect(third.includes(name) && third.includes(p.version), `${name} ${p.version} in THIRD_PARTY`).toBe(true);
      expect(direct.has(name) || ['@preact/signals-core', 'i18next'].includes(name), `${name} is neither a dependency nor a known one below`).toBe(true);
    }
    expect(shipped.length).toBeGreaterThanOrEqual(11);
  });

  test('[PRIV-LICENCES-ALL] the fonts, opening_hours, the MIT note, Open-Meteo, Copernicus and OpenStreetMap are credited as the spec says', () => {
    const text = page().replace(/\s+/g, ' ');
    const html = read('public/legal/licences/index.html');
    for (const part of ['SIL OPEN FONT LICENSE Version 1.1', 'Source Sans 3', 'Copyright 2010-2020 Adobe', 'IBM Corp.', 'LGPL-3.0-only', 'Open Database Licence',
      'MIT licence', "covers only the project's own code", 'CC BY 4.0', 'Copernicus', '© OpenStreetMap contributors', 'BSD 2-Clause']) {
      expect(text, part).toContain(part);
    }
    for (const part of ['https://github.com/opening-hours/opening_hours.js/tree/v3.15.0', 'opening_hours-3.15.0.tgz', 'https://www.openstreetmap.org/copyright', 'wayfinch-data.pages.dev', 'pipeline/']) {
      expect(html, part).toContain(part);
    }
    expect(read('THIRD_PARTY')).toContain("covers only the project's own code");
    // The version in the source links is the version that is pinned.
    expect(deps().opening_hours).toBe('3.15.0');
  });
});

describe('nothing from outside', () => {
  test('[PRIV-NO-OUTSIDE] the built shell and legal pages (HTML, CSS, JS) load no outside code or font', () => {
    const own = join('tools', 'bags');
    const files = [...site.keys()].filter((f) => /\.(html|css|js)$/.test(f) && !f.includes(own));
    expect(files.length).toBeGreaterThan(8);
    for (const name of files) {
      const body = builtText(name);
      if (name.endsWith('.html')) {
        const doc = docOf(body);
        for (const el of doc.querySelectorAll('script[src], link[href], img[src], iframe[src], source[src]')) {
          const url = el.getAttribute('src') ?? el.getAttribute('href') ?? '';
          if (el.tagName === 'LINK' && !['stylesheet', 'modulepreload', 'preload', 'icon', 'apple-touch-icon', 'manifest'].includes(el.getAttribute('rel') ?? '')) continue;
          expect(/^(https?:)?\/\//.test(url), `${name} loads ${url}`).toBe(false);
        }
      }
      if (name.endsWith('.css')) {
        expect(/@import\s+(url\()?['"]?https?:/.test(body), `${name} imports from outside`).toBe(false);
        for (const m of body.matchAll(/url\(\s*['"]?(https?:\/\/[^'")]+)/g)) throw new Error(`${name} loads ${m[1]}`);
      }
      if (name.endsWith('.js') && !name.endsWith('offline-worker.js')) {
        expect(/import\(\s*['"`]https?:/.test(body), `${name} imports code from outside`).toBe(false);
        expect(/from\s*['"]https?:/.test(body), `${name} imports code from outside`).toBe(false);
        expect(/importScripts\(\s*['"`]https?:/.test(body), `${name} imports scripts from outside`).toBe(false);
      }
    }
    expect(builtFile('legal', 'legal.css').byteLength).toBeGreaterThan(100);
  });
});

// What stays on the device, two more kinds (review of PR 158, M3): the Bike finder's answers (copilot:bikeFinder:v1) and the ticks of Before
// you leave (copilot:tripPrep:v1). The page's only other change of words since the hash below.
const PRIVACY_ADDED = ' your answers in Find a bike type, your ticks in Before you leave,';
test('[BF-STORE] the privacy page names the Bike finder\'s answers and Before you leave\'s ticks among what stays on the device', () => {
  const text = textOfFile('public/legal/privacy/index.html').replace(/\s+/g, ' ');
  expect(text).toContain(`tyre details,${PRIVACY_ADDED} the place data`);
});

describe('the legal pages on a phone: only markup and style changed', () => {
  // Taken from the files as they were on 6 November 2026, before the phone fixes (body text, whitespace single-spaced). The three
  // pages' wording must not change by a character in that work. When the owner edits the wording, replace the hash with the new one.
  const TEXT_HASH: Record<string, string> = {
    privacy: '0c89455ea0dca1e1697c061207891b5159e6601dfe880ff69d8eabb34871b32f', // Owner-approved backup wording, 15 December 2026.
    licences: 'e046795857c1368139c9261c051a94bd34b73442c0d1dc401835d345810c8b4f',
    imprint: '600d647d43c99cc6ad200f4e0f65adaadbcd723980b9b947d2a87df61e9cc064',
  };
  const AI_LINE = "Drafted by an AI from the project's spec. Not legal advice.";
  for (const [name, hash] of Object.entries(TEXT_HASH)) {
    test(`[LEGAL-PHONE-TEXT] the ${name} page's text is the same, character for character`, () => {
      // The bar's words are the one top bar's of every tool (owner's list of 7 Nov 2026, items 8 and 9); every other character as it was; the font credit changed from Barlow to Source Sans 3 (owner's choice, 9 Nov 2026).
      const doc = docOf(read(`public/legal/${name}/index.html`));
      // The new feedback interface has its own check. The original legal wording keeps its existing hash.
      const feedback = doc.querySelectorAll('a[data-page-feedback]');
      expect([...feedback].map((button) => button.textContent)).toEqual(['Feedback']);
      feedback.forEach((button) => button.remove());
      const disclosure = doc.querySelectorAll('tr[data-feedback-disclosure]');
      expect(disclosure.length).toBe(name === 'privacy' ? 2 : 0);
      for (const row of disclosure) expect(row.textContent).toMatch(/OpenStreetMap.ID.*domain/i);
      disclosure.forEach((row) => row.remove());
      const dictation = [...doc.querySelectorAll('tr[data-dictation]')];
      expect(dictation.map(row => [...row.children].map(c => c.textContent))).toEqual(name === 'privacy' ? [
        ['Offline voice (Hugging Face and jsDelivr)', 'IP address and file requests. Audio and transcripts stay on your device.', 'Only when you request the download', 'Remove voice files in Finch settings or clear site data.'],
        ['Offline-Sprache (Hugging Face und jsDelivr)', 'IP-Adresse und Dateianfragen. Aufnahme und erkannter Text bleiben auf deinem Gerät.', 'Nur beim angeforderten Download', 'Sprachdateien in den Finch-Einstellungen oder über die Websitedaten löschen.'],
      ] : []);
      dictation.forEach(row => row.remove());
      const navigation = [...doc.querySelectorAll('span[data-navigation-disclosure]')];
      expect(navigation.map(span => span.textContent)).toEqual(name === 'privacy' ? [
        ' or start GPS in Navigation. Live fixes and the short return trail stay in memory and are discarded when navigation stops or the app is hidden.',
        ' oder beim Start von GPS in der Navigation. Live-Positionen und die kurze Rückspur bleiben im Arbeitsspeicher. Beim Beenden der Navigation oder beim Wechsel in den Hintergrund werden sie verworfen.',
      ] : []);
      navigation.forEach(span => span.remove());
      // Check every added map notice before comparing the entire pre-map wording
      // with its unchanged fingerprint. No existing text belongs in these entries.
      const maintenance = [...doc.querySelectorAll('p[data-maintenance-disclosure]')];
      expect(maintenance.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Wayfinch stores the mileage and maintenance reminders you enter for each bike in this browser. They travel with your Wayfinch backup. The app uses your readings and the date to show reminders inside the app.'],
        ['de', 'Wayfinch speichert deine Kilometerstände und Wartungserinnerungen pro Fahrrad in diesem Browser. Sie sind in deiner Wayfinch-Datensicherung enthalten. Die App zeigt Erinnerungen anhand deiner Angaben und des Datums an.'],
      ] : []);
      maintenance.forEach((p) => p.remove());
      const meals = [...doc.querySelectorAll('p[data-meals-disclosure]')];
      expect(meals.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Food preferences, quantities, costs and shopping stops are saved in this browser and in your unencrypted backup. Trip proposals omit the shopping list and these settings.'],
        ['de', 'Ernährungswünsche, Mengen, Kosten und Einkaufsstopps bleiben in diesem Browser und in deiner unverschlüsselten Sicherung. Tourvorschläge enthalten weder die Einkaufsliste noch diese Einstellungen.'],
      ] : []);
      meals.forEach((p) => p.remove());
      const battery = [...doc.querySelectorAll('p[data-battery-disclosure]')];
      expect(battery.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Your battery plan includes the combined weight of bike and rider, luggage and charging stops. It stays in this browser and your unencrypted backup. Trip proposals omit it.'],
        ['de', 'Der Akkuplan enthält das gemeinsame Gewicht von Rad und Fahrer, Gepäck und Ladepausen. Er bleibt in diesem Browser und in deiner unverschlüsselten Sicherung. Tourvorschläge enthalten ihn nicht.'],
      ] : []);
      battery.forEach((p) => p.remove());
      const pace = [...doc.querySelectorAll('p[data-pace-disclosure]')];
      expect(pace.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Your personal riding times stay in this browser and in your unencrypted backup. They are kept across trips. You can delete them in the riding time estimate. Shared trips leave them out.'],
        ['de', 'Deine persönlichen Fahrzeiten bleiben in diesem Browser und in deiner unverschlüsselten Sicherung. Sie gelten für alle Touren. Du kannst sie in der Fahrzeitprognose löschen. Beim Teilen einer Tour bleiben sie privat.'],
      ] : []);
      pace.forEach((p) => p.remove());
      const profile = [...doc.querySelectorAll('p[data-travel-disclosure]')];
      expect(profile.map(p => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Your travel profile stores your targets and learning choice in this browser only, outside backups. If you opt in, it uses your riding times, saved plans, budgets and gear reviews locally. You can turn learning off or delete the profile under You. This leaves the original records intact.'],
        ['de', 'Dein Reiseprofil speichert Ziele und Lernfreigabe nur in diesem Browser, außerhalb von Sicherungen. Mit deiner Zustimmung wertet es Fahrzeiten, gespeicherte Reisepläne, Budgets und Gepäckbewertungen lokal aus. Unter Du kannst du das Lernen ausschalten oder das Profil löschen. Die ursprünglichen Einträge bleiben erhalten.'],
      ] : []);
      profile.forEach(p => p.remove());
      const groups = [...doc.querySelectorAll('p[data-group-disclosure]')];
      expect(groups.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Group planning stores names, bikes, speeds, free capacity, shared items, meeting notes and payments in this browser and in your backup. Only a group proposal includes this list with the GPS track. Review it before you share the unencrypted file.'],
        ['de', 'Namen, Fahrräder, Tempo, freier Platz, Gruppengepäck, Treffpunkte und Zahlungen bleiben in diesem Browser und in deiner Sicherung. Nur der Gruppenvorschlag enthält diese Angaben zusammen mit der GPS-Strecke. Prüfe die Vorschau, bevor du die unverschlüsselte Datei teilst.'],
      ] : []);
      groups.forEach((p) => p.remove());
      const passes = [...doc.querySelectorAll('p[data-pass-disclosure]')];
      expect(passes.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Your bike passports stay in this browser. Your unencrypted backup includes frame numbers, photos, purchase receipts, components and maintenance costs. Shared trips leave them out. You can delete each passport in Bike care.'],
        ['de', 'Deine Fahrradpässe bleiben in diesem Browser. Die unverschlüsselte Sicherung enthält Rahmennummern, Fotos, Kaufbelege, Bauteile und Wartungskosten. Beim Teilen einer Tour bleiben diese Daten privat. Du kannst jeden Pass in der Fahrradpflege löschen.'],
      ] : []);
      passes.forEach((p) => p.remove());
      const journal = [...doc.querySelectorAll('p[data-journal-disclosure]')];
      expect(journal.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'Your travel journal stays in this browser. It saves your notes, ride details and smaller copies of the photos you choose. Your backup includes the active journal. Shared day plans leave it out.'],
        ['de', 'Dein Reisetagebuch bleibt in diesem Browser. Es speichert deine Notizen, Fahrdaten und kleinere Kopien der ausgewählten Fotos. Deine Datensicherung enthält das aktive Tagebuch. Geteilte Tagespläne enthalten es nicht.'],
      ] : []);
      journal.forEach((p) => p.remove());
      const transfer = [...doc.querySelectorAll('p[data-transfer-disclosure]')];
      expect(transfer.map((p) => [p.closest('section')?.lang, p.textContent])).toEqual(name === 'privacy' ? [
        ['en', 'If you include your library in a backup, the file also contains saved trips, GPX routes, variants, packing lists, expenses and journals with photos. The file is unencrypted. Wayfinch does not upload it. You decide how to transfer it to your other device.'],
        ['de', 'Wenn du die Bibliothek mitsicherst, enthält die Datei auch gespeicherte Touren, GPX-Strecken, Varianten, Packlisten, Ausgaben und Tagebücher mit Fotos. Die Datei ist unverschlüsselt. Wayfinch lädt sie nicht hoch. Du entscheidest, wie du sie auf dein anderes Gerät überträgst.'],
      ] : []);
      transfer.forEach((p) => p.remove());
      const map = [...doc.querySelectorAll('[data-route-map-disclosure]')];
      if (name === 'privacy') {
        expect(map.map((row) => row.closest('section')?.lang)).toEqual(['en', 'de']);
        expect(map.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
          ['Route map: street tiles from tile.openstreetmap.org (OpenStreetMap Foundation, United Kingdom)',
            'Tiles for the visible area, IP address and site origin', 'Only while you choose to show streets online', 'See the OSMF privacy policy'],
          ['Streckenkarte: Straßenkarte von tile.openstreetmap.org (OpenStreetMap Foundation, Vereinigtes Königreich)',
            'Kacheln für den sichtbaren Ausschnitt, IP-Adresse und Herkunftsseite', 'Nur solange du Straßen online einblendest', 'Siehe Datenschutzerklärung der OSMF'],
        ]);
        for (const row of map) {
          expect(row.matches('tbody > tr')).toBe(true);
          expect(row.querySelector('td > a')?.getAttribute('href')).toBe('https://osmfoundation.org/wiki/Privacy_Policy');
          expect(row.textContent).toBe([...row.children].map((cell) => cell.textContent).join(''));
        }
      } else if (name === 'licences') {
        expect(map.map((item) => item.textContent)).toEqual([
          'The route map also uses Leaflet 1.9.4. It loads tiles from tile.openstreetmap.org (© OpenStreetMap contributors) only when you choose to show streets online.',
        ]);
        expect(map[0]!.matches('ul > li')).toBe(true);
      } else expect(map).toHaveLength(0);
      map.forEach((entry) => entry.remove());
      const text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
      expect(text.startsWith(`${TL.toolsBack} `)).toBe(true);
      // The line that said an AI drafted the text came off all three pages (the owner's ruling of 14 Nov 2026, sweep 59; LEGAL-NO-AI-LINE):
      // it stood right after the bar's words, and is put back there below, so the hash is still the one of 6 Nov.
      expect(text.includes(AI_LINE)).toBe(false);
      // The tab's new name, "En route" for "Ahead" (owner's finding M, 8 Nov 2026), is one of the privacy page's three changes of words (the third: the delete button's new name, sweep 14 Nov, 51); the other is "Prepare this route" for "Get ready offline" (owner's choice, 9 Nov 2026).
      const got = sha256(text.replace(TL.toolsBack, `← Wayfinch ${AI_LINE}`).replace('(Trip, En route, Tools, You)', '(Trip, Ahead, Tools, You)').replaceAll('Prepare this route', 'Get ready offline').replace('Delete Wayfinch data from this phone', 'Delete co-pilot data').replace(PRIVACY_ADDED, ''));
      expect(got === hash ? 'same' : `different: ${got}`).toBe('same');
    });
  }
});

// The one top bar of every tool (owner's list of 7 Nov 2026, items 8 and 9): one source, src/ui/back-bar/, built for the pages that are not
// the app as /back-bar.js and /back-bar.css; the legal pages and the bag planner load both, and the worker holds them for offline.
describe('the one top bar on the pages that are not the app', () => {
  test('[WF-BAR] the launch build serves /back-bar.js (a plain script) and /back-bar.css, precached; the imprint, privacy, licences (through legal.css) and the bag planner load both and mark their bar', () => {
    const build = JSON.parse(builtText('build.json')) as { files: Record<string, string> };
    expect(Object.keys(build.files)).toEqual(expect.arrayContaining(['/back-bar.js', '/back-bar.css']));
    const js = builtText('back-bar.js');
    expect(js).not.toMatch(/^\s*(import|export)\s/m);
    expect(js).toContain('wf-bar-away');
    expect(builtText('back-bar.css')).toContain('.wf-bar-away');
    for (const page of ['legal/imprint/index.html', 'legal/privacy/index.html', 'legal/licences/index.html', 'tools/bags/index.html']) {
      const doc = docOf(builtText(page));
      expect(doc.querySelector('script[src="/back-bar.js"][defer]'), page).not.toBeNull();
      // the bag planner links the bar's stylesheet; the legal pages keep their one stylesheet, which imports it
      if (page.startsWith('legal/')) expect(builtText('legal', 'legal.css')).toContain("@import url('/back-bar.css');");
      else expect(doc.querySelector('link[rel="stylesheet"][href="/back-bar.css"]'), page).not.toBeNull();
      const bars = doc.querySelectorAll('.wf-bar');
      expect(bars.length, page).toBe(1);
      expect(bars[0]!.querySelector('a')!.textContent, page).toBe(TL.toolsBack);
    }
  });
});

test('[YOU-WORDS] the privacy page names the delete button as You shows it', () => {
  expect(docOf(read('public/legal/privacy/index.html')).body.textContent).toContain(`under You, ${Y.youDelete}`);
});

test('[LEGAL-ICON] every legal page names the app icon, so no page asks for /favicon.ico', () => {
  for (const page of ['imprint', 'privacy', 'licences']) {
    expect(docOf(read(`public/legal/${page}/index.html`)).querySelector('link[rel="icon"]')?.getAttribute('href'), page).toBe('/icons/icon-192.png');
  }
  expect(read('tools/build-legal.mjs')).toContain('<link rel="icon" href="/icons/icon-192.png"');
});

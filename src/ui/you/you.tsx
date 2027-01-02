// The You tab (spec section 3.5): the rider, the water they can carry, water learning, their bikes, settings, their data and the
// legal pages. It renders what the store gives and works out no answer of its own. Loaded when You is first opened (it is its own
// chunk), so the first screen does not carry it.
import { useCallback, useEffect, useState } from 'preact/hooks';
import { Y } from '../../core/wording/en-you.ts';
import { W } from '../../core/wording/en.ts';
import { keepFreshLabel } from '../../core/wording/en-trip-fields.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { keepFreshOffered } from '../../data/refresh.ts';
import { onChanged } from '../../store/changed.ts';
import { Card, CardsExpanded } from '../card.tsx';
import { displayChoice } from '../display-choice.ts';
import { useFollowing } from '../follow.ts';
import { InfoHelp } from '../info-help.tsx';
import { chooseLanguage, fillText, language, useGermanTripText } from '../language.ts';
import type { AppLanguage, Translate } from '../language.ts';
import { LegalLinks } from '../legal/links.tsx';
import { screenSignal } from '../nav.ts';
import { focusSection } from '../section-focus.ts';
import type { ThemeChoice } from '../theme-apply.ts';
import { applyTheme, themeChoice } from '../theme-apply.ts';
import { noteThemeChoice, themeNow } from '../theme-choice.ts';
import { Choice } from '../trip/settings.tsx';
import { AT_BIKES, BikesCards } from './bikes.tsx';
import { DataCard } from './data.tsx';
import { LearnCard } from './learn.tsx';
import { RiderCards } from './rider.tsx';
import { TravelButton } from '../travel.tsx';
import type { YouServices, YouSnapshot } from './services.ts';
import './you.css';

function LanguageChoice() {
  return (
    <label class="field" lang={language.value}>
      <span>{language.value === 'de' ? 'Sprache für Tourplanung' : 'Language for trip planning'}</span>
      <select value={language.value} onChange={(e) => chooseLanguage(e.currentTarget.value === 'de' ? 'de' : 'en')}>
        <option value="en" lang="en">English</option>
        <option value="de" lang="de">Deutsch</option>
      </select>
    </label>
  );
}

function SettingsCard({ services, snap, reload, say, lang }: {
  services: YouServices; snap: YouSnapshot; reload: () => Promise<void>; say: Translate; lang: AppLanguage;
}) {
  const { settings } = snap;
  const [fresh, setFresh] = useFollowing(settings.keepFresh);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (field: 'theme' | 'keepFresh', value: unknown): Promise<boolean> => {
    const result = await services.writeSettings({ [field]: value });
    setProblem(result.ok ? null : (result.reasons[field] ?? result.note ?? W.appStoreNotKept));
    // One theme for both apps: the bag planner reads this choice and shows it too (owner's try-out, 5 Nov 2026)
    if (result.ok && field === 'theme') { noteThemeChoice(value as ThemeChoice); applyTheme(themeNow()); }
    await reload();
    return result.ok;
  };
  return (
    <Card fold lang={lang} title={say(Y.youSettingsTitle)}>
      <div data-you-settings>
        <LanguageChoice />
        <Choice
          name="theme" legend={say(Y.youThemeLegend)} value={themeChoice.value} onPick={(v) => save('theme', v)}
          options={[['auto', say(Y.youThemeAuto)], ['light', say(Y.youThemeLight)], ['dark', say(Y.youThemeDark)]]}
        />
        {keepFreshOffered(services.weatherMode) ? (
          <div class="field">
            <div class="with-info">
              <label class="choice-option">
                <input type="checkbox" name="keep-fresh" checked={fresh} onChange={async (e) => { const on = e.currentTarget.checked; setFresh(on); if (!(await save('keepFresh', on))) setFresh(settings.keepFresh); }} />
                <span>{say(keepFreshLabel)}</span>
              </label>
              <InfoHelp title={say(keepFreshLabel)} closeLabel={say(W.appAheadClose)}>{say(TR.appTripKeepFreshWhy)}</InfoHelp>
            </div>
          </div>
        ) : null}
        {problem ? <p class="field-problem" role="alert">{say(problem)}</p> : null}
        {typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent) ? <p class="muted" data-you-install>{say(Y.youInstallAndroid)}</p> : null}
      </div>
    </Card>
  );
}

const sections = [
  ['rider', Y.youRiderTitle], ['capacity', Y.youWater], ['you-settings', Y.youSettingsTitle], ['export-import', Y.youData],
] as const;

const sectionsExpanded = displayChoice('wf:you:expanded');

export function YouScreen({ services }: { services: YouServices }) {
  const [expanded, setExpanded] = useState(sectionsExpanded.enabled);
  const german = useGermanTripText();
  const [snap, setSnap] = useState<YouSnapshot | null>(null);
  const reload = useCallback(async (): Promise<void> => { setSnap(await services.load()); }, [services]);
  useEffect(() => {
    void reload();
    // Another window's change to the profile, settings or rides is read again.
    return onChanged(() => void reload());
  }, [reload]);
  // #/you/legal opens You at its legal links.
  const atLegal = screenSignal.value === 'you/legal';
  const loaded = snap !== null;
  useEffect(() => {
    if (atLegal && loaded) document.querySelector('[data-legal-links]')?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }, [atLegal, loaded]);
  // An explicit transfer link opens Data, leaving all file choices to the rider.
  useEffect(() => {
    if (!loaded || typeof window === 'undefined') return;
    const showData = () => {
      if (location.hash === '#/you?transfer') focusSection('.card:has([data-export-import]) > h2');
    };
    showData();
    window.addEventListener('hashchange', showData);
    return () => window.removeEventListener('hashchange', showData);
  }, [loaded]);
  // Back from the bag planner's Bike details, opened from the bikes: You opens at the bikes, once.
  useEffect(() => {
    const state = (typeof history === 'undefined' ? null : history.state) as { wfAt?: unknown } | null;
    if (!loaded || state?.wfAt !== AT_BIKES) return;
    focusSection('.card:has([data-bikes]) > h2');
    try { history.replaceState({ ...state, wfAt: null }, ''); } catch { /* the mark stays: the next return lands there too */ }
  }, [loaded]);

  const say = german?.say ?? fillText;
  const lang = german ? 'de' : 'en';
  if (snap === null) return <p class="muted" lang={lang} aria-busy="true">{say(Y.youLoading)}</p>;
  return (
    <div data-you-loaded>
      {snap.available ? null : <p class="notice" role="status" lang={lang}>{say(Y.youUnavailable)}</p>}
      <nav class="you-sections" lang={lang} aria-label={say(Y.youSections)}>
        {sections.map(([key, title]) => (
          <button key={key} type="button" class="btn" onClick={() => focusSection(`.card:has([data-${key}]) > h2`)}>{say(title)}</button>
        ))}
        <TravelButton de={!!german} />
        <button type="button" class="btn" onClick={() => {
          sectionsExpanded.set(!expanded);
          setExpanded(!expanded);
        }}>{expanded ? (german ? 'Alle einklappen' : 'Collapse all') : (german ? 'Alle ausklappen' : 'Expand all')}</button>
      </nav>
      <CardsExpanded.Provider value={expanded}>
        <div>
          <BikesCards key={themeChoice.value} say={say} lang={lang} />
          <RiderCards services={services} snap={snap} reload={reload} translate={german?.say} lang={lang} />
          <LearnCard services={services} snap={snap} reload={reload} say={say} lang={lang} />
        </div>
        <div>
          <SettingsCard services={services} snap={snap} reload={reload} say={say} lang={lang} />
          <DataCard hasTrip={snap.hasTrip} services={services} reload={reload} german={german} pending={services.pendingBagDelete()} />
          <LegalLinks />
        </div>
      </CardsExpanded.Provider>
    </div>
  );
}

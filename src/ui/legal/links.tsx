// The links to the three legal pages (spec sections 3.5 and 10). They are plain pages of the site, precached by the worker, so they
// open in flight mode. They are ordinary links, not routes: the page is served by the site itself.
import { Y } from '../../core/wording/en-you.ts';
import { Card } from '../card.tsx';
import { language } from '../language.ts';

export const LEGAL_PAGES = [
  { href: '/legal/imprint/', label: Y.youImprint, de: 'Impressum', note: Y.youImprintLanguage },
  { href: '/legal/privacy/', label: Y.youPrivacy, de: 'Datenschutz', anchor: '#de' },
  { href: '/legal/licences/', label: Y.youLicences, de: 'Lizenzen und Daten (Englisch)' },
] as const;

export function LegalLinks() {
  const de = language.value === 'de';
  return (
    <Card title={de ? 'Rechtliches' : Y.youLegalTitle}>
      <ul class="you-legal" data-legal-links>
        {LEGAL_PAGES.map(page => <li key={page.href}>
          <a class="btn" href={page.href + (de && 'anchor' in page ? page.anchor : '')}
            aria-describedby={!de && 'note' in page ? 'imprint-language' : undefined}>{de ? page.de : page.label}</a>
          {!de && 'note' in page && <span id="imprint-language" class="muted"> {page.note}</span>}
        </li>)}
      </ul>
      <p class="muted">{de ? 'Wayfinch hilft bei der Planung. Wasserbedarf, Wetter und Reifendruck sind Schätzungen.' : Y.youLegalNote}</p>
    </Card>
  );
}

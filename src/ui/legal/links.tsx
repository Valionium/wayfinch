// The links to the three legal pages (spec sections 3.5 and 10). They are plain pages of the site, precached by the worker, so they
// open in flight mode. They are ordinary links, not routes: the page is served by the site itself.
import { Y } from '../../core/wording/en-you.ts';
import { Card } from '../card.tsx';
import { language } from '../language.ts';

export const LEGAL_PAGES = [
  { href: '/legal/imprint/', label: Y.youImprint },
  { href: '/legal/privacy/', label: Y.youPrivacy },
  { href: '/legal/licences/', label: Y.youLicences },
] as const;

export function LegalLinks() {
  return (
    <Card title={Y.youLegalTitle}>
      <ul class="you-legal" data-legal-links>
        {LEGAL_PAGES.map((page) => <li key={page.href}><a class="btn" href={language.value === 'de' && page.href === '/legal/privacy/' ? `${page.href}#de` : page.href}>{page.label}</a></li>)}
      </ul>
      <p class="muted">{Y.youLegalNote}</p>
    </Card>
  );
}

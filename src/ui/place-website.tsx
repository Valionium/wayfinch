import { websiteLink } from '../core/places/contact.ts';
import { askedBy } from './finch/button.tsx';

const form = '/tools/feedback/report.js';
export const loadReport = () => import(/* @vite-ignore */ form);

export function reportPlace(id: string | null | undefined, name: string | null | undefined, website: string | null | undefined, de: boolean) {
  if (!id || !/^[nwr][1-9]\d{0,14}$/.test(id)) return null;
  const label = de ? 'Ort melden' : 'Report place';
  return <button type="button" class="btn place-report" aria-haspopup="dialog" aria-label={label + ' · ' + (name || id)}
    onClick={async e => {
      const button = e.currentTarget;
      try {
        const { report } = await loadReport();
        const href = website && websiteLink(website);
        if (button.isConnected) report(button, de, id, name, href && new URL(href).hostname, askedBy);
      } catch {
        alert(de ? 'Formular nicht verfügbar.' : 'Form unavailable.');
      }
    }}>{label}</button>;
}

// Check even links from earlier answer snapshots. Display the parsed host
// before the rider decides, and never contact it to test its availability.
export function PlaceWebsite({ url, de, shown, description, label }: {
  url: string; de: boolean; shown: string; description?: string | undefined; label?: string;
}) {
  const href = websiteLink(url);
  if (!href) return null;
  const host = new URL(href).hostname;
  const text = shown.includes(host) ? shown : shown + ' · ' + host;
  const check = (event: MouseEvent) => {
    if (!window.confirm(host + '\n\n' + (de
      ? 'Ungeprüfte Website. Die Adresse könnte inzwischen jemand anderem gehören. Trotzdem öffnen?'
      : 'Unverified website. This address may now belong to someone else. Open anyway?'))) event.preventDefault();
  };
  return <a class={description ? 'btn ah-link' : 'btn linky'} href={href} target="_blank" rel="noopener noreferrer"
    aria-describedby={description} aria-label={label && text + ' · ' + label} onClick={check} onAuxClick={check}>
    {text}
  </a>;
}

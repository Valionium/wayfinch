import { websiteLink } from '../core/places/contact.ts';

// Check even links from earlier answer snapshots. Display the parsed host
// before the rider decides, and never contact it to test its availability.
export function PlaceWebsite({ url, de, shown, description, label }: {
  url: string; de: boolean; shown: string; description?: string | undefined; label?: string;
}) {
  const href = websiteLink(url);
  if (!href) return null;
  const host = new URL(href).hostname;
  const check = (event: MouseEvent) => {
    if (!window.confirm(host + '\n\n' + (de
      ? 'Ungeprüfte Website. Die Adresse könnte inzwischen jemand anderem gehören. Trotzdem öffnen?'
      : 'Unverified website. This address may now belong to someone else. Open anyway?'))) event.preventDefault();
  };
  return <a class={description ? 'btn ah-link' : 'btn linky'} href={href} target="_blank" rel="noopener noreferrer"
    aria-describedby={description} aria-label={label && label + ' · ' + host} onClick={check} onAuxClick={check}>
    {shown}{!shown.includes(host) && ' · ' + host}
  </a>;
}

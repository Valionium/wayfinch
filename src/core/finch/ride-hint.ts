import type { Screen } from '../screen/screen.ts';

export function hint({ ride, cards }: Screen, today: string, topics?: readonly string[]) {
  if (ride.noRide || ride.pause || ride.phase !== 'riding' || ride.date !== today) return null;
  for (const topic of ['weather', 'daylight', 'water', 'food'] as const) {
    if (topics && !topics.includes(topic)) continue;
    const card = cards[topic];
    if (card.status === 'warning' && !card.freshness.stale) return topic;
  }
  return null;
}

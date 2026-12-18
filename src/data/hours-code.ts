import { holidaysFor } from '../core/hours/holidays.ts';
import { placeSpans, spellings, wallToInstant } from '../core/hours/spans.ts';

// Keep the parser and the dictionary lazy. A failed request can be retried
// on the next preparation without reloading the app or using an empty table.
let ready: Promise<void> | undefined;
export async function hoursCode() {
  if (spellings) {
    const { url, fill } = spellings;
    ready ??= fetch(url).then((response) => {
      if (!response.ok) throw Error('hours dictionary');
      return response.text();
    }).then((rows) => { fill(rows); }).catch((error: unknown) => {
      ready = undefined;
      throw error;
    });
    await ready;
  }
  return { holidaysFor, placeSpans, wallToInstant };
}

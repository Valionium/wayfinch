import { expect, test } from 'vitest';
import { routeRequest } from '../../../../src/core/finch/query.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { appHelp } from '../../../../src/core/finch/help.ts';

test('[FINCH-PLAN] only two named endpoints become a proposal, in either app language', () => {
  expect(routeRequest('bau mir eine route von heidelberg nach mannheim')).toEqual(['heidelberg', 'mannheim']);
  expect(routeRequest('Kannst du mir bitte eine Route von Frankfurt am Main nach Bad Nauheim planen?')).toEqual(['Frankfurt am Main', 'Bad Nauheim']);
  expect(routeRequest('Could you plan a route from Bath to Bristol?')).toEqual(['Bath', 'Bristol']);
  expect(routeRequest('Plane eine Radtour von Bad Dürkheim nach Köln!')).toEqual(['Bad Dürkheim', 'Köln']);
  expect(routeRequest('Plan a bike route from Newcastle upon Tyne to York.')).toEqual(['Newcastle upon Tyne', 'York']);
  for (const raw of ['Keine Route von Bonn nach Köln', 'Route von A nach B über Düsseldorf', 'Route von Bonn nach Bonn',
    'Route von Bonn nach Köln und zurück', 'Route von Bonn nach https://bad.test', 'Route von Bonn nach Köln morgen um 9', 'Von A nach B?'])
    expect(routeRequest(raw), raw).toBeUndefined();
});

test('[FINCH-KNOW] packing questions can open the planner', () => {
  for (const q of ['kann ich meine Taschen irgendwie packen?', 'Can I pack my bags here?']) {
    expect(intent(q).guide).toBe('bag planner');
    expect(appHelp(q, true, '#/trip', intent(q))?.href).toBe('/tools/bags/#ride');
  }
});

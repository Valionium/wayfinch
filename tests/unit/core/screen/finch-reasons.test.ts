import { test, expect } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent, reply } from '../../../../src/core/finch/talk.ts';
import type { Facts } from '../../../../src/core/finch/ride.ts';

test('[FINCH-KNOW] calculation questions explain the basis, not just how to open the form', () => {
  for (const [question, token] of [
    ['Warum ist der Druck hinten höher als vorne?', 'Radlast'],
    ['Wie berechnet Wayfinch den Reifendruck?', 'Breite'],
    ['Was ist der Unterschied zwischen Tubeless und Schlauch?', 'Dichtmilch'],
    ['Wie wird die Reichweite meines E-Bikes berechnet?', 'Wh'],
    ['How is my arrival time calculated?', 'pace'],
    ['Wie werden die Höhenmeter berechnet?', 'Höhen'],
    ['How are the stages calculated?', 'stage'],
    ['Wie wird mein Wasserbedarf berechnet?', 'Wasser'],
    ['How does Wayfinch calculate my budget?', 'budget'],
    ['Wie bestimmt ihr das Regenrisiko?', '50 %'],
    ['Wie viel Tageslichtpuffer plant ihr ein?', 'Sonnenuntergang'],
    ['How is group gear distributed?', 'weight'],
    ['Wie berechnet ihr die späteste Abfahrt?', 'Öffnungszeiten'],
    ['How does wait or go work?', 'rain'],
    ['Woher kommt die Empfehlung im Fahrradfinder?', 'Antworten'],
  ] as const) {
    const topic = appHelp(question, !question.startsWith('How'), '#/trip');
    expect(topic?.id, question).toMatch(/^calc-/);
    expect(topic?.answer, question).toContain(token);
  }
});

test('[FINCH-KNOW] a reason for bag count uses the actual preview and states if something did not fit', () => {
  const request = 'Warum schlägt mir Wayfinch genau diese Taschen vor?';
  expect(appHelp(request, true, '#/trip')).toBeUndefined();
  const answer = reply({ bags: { count: 3, over: true, kg: 5.2, kitL: 12.5, mountedL: 11 } } as Facts, intent(request), true);
  expect(answer).toContain('12,5 l');
  expect(answer).toContain('11 l');
  expect(answer).toContain('ohne Platz');
});

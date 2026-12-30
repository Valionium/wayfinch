import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';

const ask = (q: string, last?: string, de = true) => appHelp(q, de, '#/trip', undefined, last);
test('[FINCH-KNOW] resolve references locally, allow topic changes, forget when closed', () => {
  const track = ask('Komoot')!;
  expect(ask('Und wie exportiere ich sie?', track.id)?.answer).toContain('Navi-Export');
  expect(ask('Und wie exportiere ich sie?')).toBeUndefined();
  expect(ask('Warum?', ask('Wo ist der Reifendruckrechner?')!.id)?.id).toBe('calc-pressure');
  expect(ask('Und wie berechnet ihr das?', ask('Akku planen')!.id)?.id).toBe('calc-battery');
  const repair = ask('Meine Kette ist gerissen')!;
  expect(ask('Mehr Details', repair.id)?.answer).toContain(repair.more!.split('\n').at(-1));
  expect(ask('App installieren', repair.id)?.answer).toContain('Safari');
  expect(ask('Wasser', repair.id)).toBeUndefined();
  expect(ask('Morgen eine Stunde später starten', track.id)).toBeUndefined();
  for (const text of ['Start an hour later tomorrow', 'I want to sleep in one hour tomorrow', 'Morgen eine Stunde länger schlafen'])
    expect(ask(text, track.id), text).toBeUndefined();
});
test('[FINCH-KNOW] clarify ambiguous symptoms before offering the appropriate repair', () => {
  const brake = ask('Meine Bremse schleift')!;
  expect(brake.choices).toEqual(['Scheibenbremse', 'Felgenbremse']);
  expect(ask('Scheibenbremse', brake.id)?.id).toEqual('care-brake-rub-disc');
  expect(ask('Felgenbremse', brake.id)?.id).toEqual('care-brake-rub-rim');
  const flat = ask('I have a flat tyre', undefined, false)!;
  expect(flat.choices).toEqual(['Inner tube', 'Tubeless']);
  expect(ask('Tubeless', flat.id, false)?.id).toBe('care-puncture-tubeless');
  expect(ask('Inner tube', flat.id, false)?.id).toBe('care-puncture-tube');
});

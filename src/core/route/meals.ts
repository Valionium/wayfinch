import type { Route, Trip } from '../types.ts';
import { effortBetween } from '../engines/pace.ts';

export type FoodPlan = {
  people: number; interval: number; diet: 'plant' | 'veggie' | 'mixed'; dinner: 'cook' | 'cold' | 'out';
  fuel: number; own: number; out: number; shops: number[]; checked: string[];
};

// Packing estimates per portion, grams and ml. Fuel is a separate group item.
// Prices are entered in cents per person and dinner. These are sample menus,
// not calorie targets or serving recommendations.
export const groceries = {
  bars: ['Snack bars', 50, 75], wraps: ['Wraps', 60, 110], hummus: ['Hummus', 80, 100],
  tuna: ['Tuna', 80, 110], cheese: ['Cheese', 60, 80], oats: ['Oats', 80, 220],
  fruit: ['Dried fruit', 30, 55], couscous: ['Couscous', 100, 145], beans: ['Cooked beans', 150, 210],
} as const;
type Id = keyof typeof groceries;
const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const tick = new RegExp('^([0-9]|[12][0-9]|3[01])/(' + Object.keys(groceries).join('|') + '|fuel)/[1-9][0-9]{0,8}$');

export function foodPlan(raw: unknown, length: number): FoodPlan | null {
  const p = raw as FoodPlan;
  if (!p || !integer(p.people, 1, 30) || !integer(p.interval, 30, 300) || !integer(p.fuel, 0, 1000)
    || !integer(p.own, 0, 100000) || !integer(p.out, 0, 100000)
    || !['plant', 'veggie', 'mixed'].includes(p.diet) || !['cook', 'cold', 'out'].includes(p.dinner)
    || !Array.isArray(p.shops) || p.shops.length > 31
    || !p.shops.every((km, i) => Number.isFinite(km) && km > (p.shops[i - 1] ?? 0) && km < length)
    || !Array.isArray(p.checked) || p.checked.length > 320 || new Set(p.checked).size !== p.checked.length
    || !p.checked.every(k => typeof k === 'string' && k.length < 24 && tick.test(k))) return null;
  const { people, interval, diet, dinner, fuel, own, out, shops, checked } = p;
  return { people, interval, diet, dinner, fuel, own, out, shops: [...shops], checked: [...checked] };
}

export function provisions(route: Route, p: FoodPlan, journey?: Trip['journey']) {
  const { people, interval, dinner } = p;
  let ride = 0, km = 0;
  const calendar = journey?.days ?? route.stages.map(() => ({ ride: true }));
  const days = calendar.map((d, i) => {
    const s = d.ride ? route.stages[ride++]! : { startKm: km, endKm: km, ridingHours: 0 };
    km = s.endKm;
    const minutes = Math.round(s.ridingHours * 60);
    return { ...s, day: i + 1, minutes, snacks: Math.ceil(minutes / interval) * people, night: i + 1 < calendar.length };
  });
  const blocks = [0, ...p.shops].map((start, index) => {
    const end = p.shops[index] ?? route.lengthKm;
    const amounts = new Map<Id, number>();
    const add = (id: Id, n: number) => { if (n > 0) amounts.set(id, (amounts.get(id) ?? 0) + n); };
    const wraps = () => {
      add('wraps', 2 * people);
      add(p.diet === 'plant' ? 'hummus' : p.diet === 'veggie' ? 'cheese' : 'tuna', people);
    };
    let dinners = 0;
    for (const day of days) {
      const { startKm, endKm, minutes } = day;
      // Meals at a stationary stop belong to the purchase on arrival, including the route finish.
      const here = start <= endKm && (endKm < end || endKm === route.lengthKm && end === endKm);
      if (startKm === endKm && here) wraps();
      if (startKm < endKm && start < endKm && end > startKm) {
        const extent = effortBetween(route, startKm, endKm);
        // A shop part-way up a climb splits the riding time, not just the km.
        // Count events in [from, to), never round each section up independently.
        const minute = (km: number) => km <= startKm ? 0 : km >= endKm ? minutes :
          minutes * (extent ? effortBetween(route, startKm, km) / extent : (km - startKm) / (endKm - startKm));
        const from = minute(start), to = minute(end);
        add('bars', people * (Math.ceil(to / interval) - Math.ceil(from / interval)));
        if (from <= minutes / 2 && to > minutes / 2) wraps();
      }
      // A shopping stop at camp can supply that evening and the next morning.
      if (day.night && here) {
        dinners += people;
        if (dinner === 'cook') { add('couscous', people); add('beans', people); }
        if (dinner === 'cold') wraps();
        add('oats', people); add('fruit', people);
      }
    }
    let grams = 0, ml = 0;
    const items = [...amounts].map(([id, count]) => {
      const [name, g, volume] = groceries[id];
      grams += g * count;
      ml += volume * count;
      return { id, key: index + '/' + id + '/' + count, name, count, grams: g * count, ml: volume * count };
    });
    const fuel = dinner === 'cook' ? dinners / people * p.fuel : 0;
    const day = days.find(d => d.endKm >= start)?.day ?? 1;
    return { day, start, end, items, grams, ml, dinners, fuel, fuelKey: index + '/fuel/' + fuel };
  });
  const meals = Math.max(0, days.length - 1) * people;
  return { days, blocks, own: meals * p.own, out: meals * p.out };
}

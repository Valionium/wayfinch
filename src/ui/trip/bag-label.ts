const positions = ['bar', 'frame', 'seat', 'top', 'rack', 'fork', 'pack'];
const en = ['Handlebar bag', 'Frame bag', 'Seat pack', 'Top tube bag', 'Pannier', 'Fork bag', 'Backpack'];
const de = ['Lenkertasche', 'Rahmentasche', 'Satteltasche', 'Oberrohrtasche', 'Gepäckträgertasche', 'Gabeltasche', 'Rucksack'];
export const bagLabel = (pos: string, german: boolean) => (german ? de : en)[positions.indexOf(pos)];

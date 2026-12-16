// Only the lazily opened water entry controls use these words.
export const WE = {
  appAheadWaterQuestion: 'How much water do you have?',
  appAheadWaterLitres: (l: string): string => `${l} L`,
  appAheadWaterCustom: 'Another amount (L)',
  appAheadWaterSet: 'Set',
  appAheadWaterYes: (l: string): string => `Yes, about ${l} L`,
};

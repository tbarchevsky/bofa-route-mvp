export function normalizeWeights(rawWeights) {
  const entries = Object.entries(rawWeights).map(([key, value]) => [key, Number(value) || 0]);
  const sum = entries.reduce((acc, [, v]) => acc + v, 0) || 1;
  return Object.fromEntries(entries.map(([key, value]) => [key, value / sum]));
}

export function normalizeMinMax(values, higherIsBetter = true) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return values.map(() => 1);
  return values.map(v => {
    const normalized = (v - min) / (max - min);
    return higherIsBetter ? normalized : 1 - normalized;
  });
}

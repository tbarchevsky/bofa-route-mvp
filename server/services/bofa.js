import { normalizeMinMax } from './normalize.js';

function averageRanks(values, higherIsBetter) {
  const indexed = values.map((value, index) => ({ value, index }));
  indexed.sort((a, b) => higherIsBetter ? b.value - a.value : a.value - b.value);

  const ranks = new Array(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j < indexed.length && indexed[j].value === indexed[i].value) j++;
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) ranks[indexed[k].index] = avgRank;
    i = j;
  }
  return ranks;
}

function rankToScore(ranks) {
  const maxRank = Math.max(...ranks);
  if (maxRank === 1) return ranks.map(() => 1);
  return ranks.map(rank => 1 - (rank - 1) / (maxRank - 1));
}

export function calculateBofa(routes, weights, method = 'numeric') {
  const costValues = routes.map(r => r.totalCostRub);
  const timeValues = routes.map(r => r.totalTimeHours);
  const safetyValues = routes.map(r => r.safetyScore);
  const transferValues = routes.map(r => r.transfers);

  let costScores, timeScores, safetyScores, transferScores;

  if (method === 'ranked') {
    costScores = rankToScore(averageRanks(costValues, false));
    timeScores = rankToScore(averageRanks(timeValues, false));
    safetyScores = rankToScore(averageRanks(safetyValues, true));
    transferScores = rankToScore(averageRanks(transferValues, false));
  } else {
    costScores = normalizeMinMax(costValues, false);
    timeScores = normalizeMinMax(timeValues, false);
    safetyScores = normalizeMinMax(safetyValues, true);
    transferScores = normalizeMinMax(transferValues, false);
  }

  return routes
    .map((route, index) => {
      const score =
        costScores[index] * weights.cost +
        timeScores[index] * weights.time +
        safetyScores[index] * weights.safety +
        transferScores[index] * weights.transfers;

      return {
        ...route,
        costScore: Number(costScores[index].toFixed(4)),
        timeScore: Number(timeScores[index].toFixed(4)),
        safetyCriterionScore: Number(safetyScores[index].toFixed(4)),
        transferScore: Number(transferScores[index].toFixed(4)),
        totalScore: Number(score.toFixed(4))
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore)
    .map((route, idx) => ({ ...route, rank: idx + 1 }));
}

export function findMaxWinningPrice(theoreticalRoute, otherRoutes, weights, method = 'numeric') {
  if (!theoreticalRoute || !otherRoutes?.length) return null;

  const cleanOthers = otherRoutes.filter(Boolean);
  if (!cleanOthers.length) return null;

  let low = 0;
  let high = Math.max(
    50000,
    Number(theoreticalRoute.totalCostRub || 0) * 3,
    ...cleanOthers.map(r => Number(r.totalCostRub || 0) * 3)
  );

  let answer = null;

  for (let i = 0; i < 22; i++) {
    const mid = Math.round((low + high) / 2);

    const candidate = {
      ...theoreticalRoute,
      totalCostRub: mid
    };

    const ranked = calculateBofa([...cleanOthers, candidate], weights, method);
    const best = ranked[0];

    const candidateIsBest =
      best &&
      best.source === candidate.source &&
      best.title === candidate.title &&
      JSON.stringify(best.transportChain || []) === JSON.stringify(candidate.transportChain || []);

    if (candidateIsBest) {
      answer = mid;
      low = mid;
    } else {
      high = mid;
    }
  }

  return answer;
}

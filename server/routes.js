import { Router } from 'express';
import { getDemoRoutes } from './providers/demoProvider.js';
import { multiSuggest, multiRoute } from './providers/multi/index.js';
import { getFlightRoutes } from './providers/flightsProvider.js';
import { getRailRoutes } from './providers/railProvider.js';
import { calculateBofa, findMaxWinningPrice } from './services/bofa.js';
import { normalizeWeights } from './services/normalize.js';
import { buildIntermodalRoutes } from './services/intermodal.js';

export const router = Router();

const demoDirections = [
  { from: 'Санкт-Петербург', to: 'Сухум' },
  { from: 'Санкт-Петербург', to: 'Сухуми' },
  { from: 'Москва', to: 'Сочи' },
  { from: 'Санкт-Петербург', to: 'Москва' }
];

function toHours(minutes) {
  return (Number(minutes) || 0) / 60;
}

function applyUserAccessTime(routes, access = {}) {
  const airportExtra = toHours(access.airportAccessMinutes) + toHours(access.airportInsideMinutes);
  const stationExtra = toHours(access.stationAccessMinutes) + toHours(access.stationInsideMinutes);

  return (routes || []).map(route => {
    const chain = route.transportChain || [];
    let extra = 0;

    if (chain.includes('plane')) extra += airportExtra;
    if (chain.includes('train') || chain.includes('bus')) extra += stationExtra;

    return {
      ...route,
      totalTimeHours: Number((Number(route.totalTimeHours || 0) + extra).toFixed(1))
    };
  });
}

function enrichRoutePresentation(route, from, to) {
  return {
    ...route,
    pathCities: Array.isArray(route.pathCities) && route.pathCities.length
      ? route.pathCities
      : [from, to]
  };
}

function getDisplayPriority(route) {
  const src = String(route.source || '');
  const chain = route.transportChain || [];
  const transfers = Number(route.transfers || 0);

  if (src === 'travelpayouts-data') return 1;
  if (src === 'tutu-schedule') return 1;
  if ((src === 'live-yandex' || src === 'live-2gis' || src === 'local-dictionary') && chain.includes('car')) return 1;

  if (src === 'composite-intermodal' && transfers <= 1) return 2;
  if (src === 'composite-intermodal' && transfers <= 2) return 3;
  if (src === 'composite-intermodal') return 4;

  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('plane')) return 5;
  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('train')) return 5;
  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('bus')) return 6;
  if (src === 'demo') return 7;

  return 6;
}

function addWhyIncluded(route) {
  const chain = route.transportChain || [];
  const src = String(route.source || '');

  if (src === 'travelpayouts-data' && chain.includes('plane')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу, потому что найден подтверждённый прямой авиамаршрут по данным Travelpayouts.'
    };
  }

  if (src === 'tutu-schedule' && chain.includes('train')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу, потому что найден подтверждённый прямой ж/д маршрут по данным расписания Tutu.'
    };
  }

  if (src === 'composite-intermodal') {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу как интермодальный сценарий. Система сначала показывает подтверждённые прямые маршруты, затем простые составные варианты, затем более сложные, и только потом — теоретические.'
    };
  }

  if ((src === 'live-yandex' || src === 'live-2gis' || src === 'local-dictionary') && chain.includes('car')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу как прямой наземный маршрут, рассчитанный через live-геокодинг.'
    };
  }

  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('plane')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу как резервный теоретический авиасценарий. Он показывается только по явному запросу пользователя или в отсутствие подтверждённых прямых и интермодальных авиасценариев.'
    };
  }

  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('train')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу как резервный теоретический ж/д сценарий, потому что подтверждённый прямой и интермодальный ж/д сценарий не найден.'
    };
  }

  if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('bus')) {
    return {
      ...route,
      whyIncluded: 'Включён в выдачу как резервный теоретический автобусный сценарий, поскольку подтверждённый автобусный источник не подключён.'
    };
  }

  if (route.whyIncluded) return route;

  return route;
}

function classifyGroundRoutes(routes) {
  const result = {
    car: [],
    planeHeuristic: [],
    trainHeuristic: [],
    busHeuristic: [],
    other: []
  };

  for (const route of routes || []) {
    const chain = route.transportChain || [];
    const src = route.source || '';

    if ((src === 'live-yandex' || src === 'live-2gis' || src === 'local-dictionary') && chain.includes('car')) {
      result.car.push(route);
      continue;
    }

    if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('plane')) {
      result.planeHeuristic.push(route);
      continue;
    }

    if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('train')) {
      result.trainHeuristic.push(route);
      continue;
    }

    if ((src === 'live-yandex-heuristic' || src === 'live-2gis-heuristic' || src === 'local-heuristic') && chain.includes('bus')) {
      result.busHeuristic.push(route);
      continue;
    }

    result.other.push(route);
  }

  return result;
}

function rewriteHeuristicPlane(route) {
  return {
    ...route,
    title: 'Теоретический авиамаршрут',
    notes: 'Теоретический сценарий: рассчитан эвристически на основе базового авиаплеча, пользовательского времени до аэропорта и времени в аэропорту. Используется только как крайний резерв или по явному запросу пользователя.'
  };
}

function rewriteHeuristicTrain(route) {
  return {
    ...route,
    title: 'Теоретический ж/д маршрут',
    notes: 'Теоретический сценарий: рассчитан эвристически на основе базового ж/д-плеча, пользовательского времени до вокзала и времени на вокзале. Используется только как крайний резерв.'
  };
}

function rewriteHeuristicBus(route) {
  return {
    ...route,
    title: 'Теоретический автобусный маршрут',
    notes: 'Теоретический сценарий: рассчитан эвристически на основе базового автобусного плеча, пользовательского времени до автовокзала и времени на автовокзале. Используется только как крайний резерв.'
  };
}

router.get('/providers', (req, res) => {
  const hasTravelpayouts = !!process.env.TRAVELPAYOUTS_API_TOKEN;

  res.json({
    providers: [
      { name: 'Наземные маршруты', mode: 'cascaded' },
      { name: 'Подсказки городов', mode: 'cascaded' },
      { name: 'Авиаданные Travelpayouts', mode: hasTravelpayouts ? 'live' : 'demo' },
      { name: 'Ж/д маршруты Tutu', mode: 'live' },
      { name: 'Интермодальные сценарии', mode: 'live' }
    ]
  });
});

router.get('/demo-directions', (req, res) => {
  res.json({ directions: demoDirections });
});

router.get('/suggest', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q || q.length < 2) return res.json({ suggestions: [] });

    const suggestions = await multiSuggest(q);
    res.json({ suggestions });
  } catch (err) {
    console.log('Suggest unavailable:', err.message);
    res.json({ suggestions: [] });
  }
});

router.post('/search', async (req, res) => {
  console.log('SEARCH start', req.body);
  const {
    from,
    to,
    date,
    method = 'numeric',
    rawWeights = { cost: 0.4, time: 0.3, safety: 0.2, transfers: 0.1 },
    access = {},
    includeTheoreticalAir = false,
    includeTheoreticalPlane = false,
    includeTheoreticalTrain = false,
    theoreticalPlanePrice = null,
    theoreticalTrainPrice = null
  } = req.body;

  if (!from || !to) {
    return res.status(400).json({ error: 'Нужно указать оба города.' });
  }

  if (from === to) {
    return res.status(400).json({ error: 'Города отправления и назначения не должны совпадать.' });
  }

  const weights = normalizeWeights(rawWeights);
  let routes = [];

  let liveGroundRoutes = [];
  console.log('SEARCH after init');
  let flightRoutes = [];
  let railRoutes = [];
  let intermodalRoutes = [];

  try {
    console.log('SEARCH before multiRoute');
    liveGroundRoutes = applyUserAccessTime(await multiRoute(from, to, access), access);
    console.log('SEARCH after multiRoute', liveGroundRoutes.length);
  } catch (err) {
    console.log('Live ground provider unavailable:', err.message);
  }

  try {
    console.log('SEARCH before flights');
    flightRoutes = applyUserAccessTime(await getFlightRoutes(from, to), access);
    console.log('SEARCH after flights', flightRoutes.length);
  } catch (err) {
    console.log('Flight provider unavailable:', err.message);
  }

  try {
    console.log('SEARCH before rail');
    railRoutes = applyUserAccessTime(await getRailRoutes(from, to), access);
    console.log('SEARCH after rail', railRoutes.length);
  } catch (err) {
    console.log('Rail provider unavailable:', err.message);
  }

  try {
    const wrappedRail = async (a, b, acc = access) =>
      applyUserAccessTime(await getRailRoutes(a, b), acc);

    const wrappedFlight = async (a, b, acc = access) =>
      applyUserAccessTime(await getFlightRoutes(a, b), acc);

    const wrappedGround = async (a, b, acc = access) =>
      applyUserAccessTime(await multiRoute(a, b, acc), acc);

    intermodalRoutes = await buildIntermodalRoutes({
      from,
      to,
      access,
      getRailRoutes: wrappedRail,
      getFlightRoutes: wrappedFlight,
      getGroundRoutes: wrappedGround
    });
  } catch (err) {
    console.log('Intermodal provider unavailable:', err.message);
  }

  console.log('SEARCH before classify');
  const ground = classifyGroundRoutes(liveGroundRoutes);
  console.log('SEARCH after classify');

  const hasVerifiedFlight = flightRoutes.some(
    r => r.source === 'travelpayouts-data' && (r.transportChain || []).includes('plane')
  );

  const hasVerifiedRail = railRoutes.some(
    r => r.source === 'tutu-schedule' && (r.transportChain || []).includes('train')
  );

  const hasIntermodalFlight = intermodalRoutes.some(
    r => (r.transportChain || []).includes('plane')
  );

  const hasIntermodalRail = intermodalRoutes.some(
    r => (r.transportChain || []).includes('train')
  );

  routes.push(...ground.car.map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));
  routes.push(...ground.other.map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));

  routes.push(...flightRoutes.map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));
  routes.push(...railRoutes.map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));
  routes.push(...intermodalRoutes.map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));

  const manualPlaneRoutes = ground.planeHeuristic
    .map(rewriteHeuristicPlane)
    .map(r => ({
      ...r,
      source: 'theoretical-plane-manual',
      totalCostRub: theoreticalPlanePrice != null ? Number(theoreticalPlanePrice) : r.totalCostRub,
      whyIncluded: 'Маршрут включён пользователем как теоретический авиасценарий для аналитического сравнения.'
    }))
    .map(r => enrichRoutePresentation(r, from, to));

  const manualTrainRoutes = ground.trainHeuristic
    .map(rewriteHeuristicTrain)
    .map(r => ({
      ...r,
      source: 'theoretical-train-manual',
      totalCostRub: theoreticalTrainPrice != null ? Number(theoreticalTrainPrice) : r.totalCostRub,
      whyIncluded: 'Маршрут включён пользователем как теоретический ж/д сценарий для аналитического сравнения.'
    }))
    .map(r => enrichRoutePresentation(r, from, to));

  if (includeTheoreticalPlane || includeTheoreticalAir) {
    routes.push(...manualPlaneRoutes);
  }

  if (includeTheoreticalTrain) {
    routes.push(...manualTrainRoutes);
  }

  routes.push(...ground.busHeuristic.map(rewriteHeuristicBus).map(addWhyIncluded).map(r => enrichRoutePresentation(r, from, to)));

  const demoRoutes = getDemoRoutes(from, to, date)
    .map(addWhyIncluded)
    .map(r => enrichRoutePresentation(r, from, to));

  routes.push(...demoRoutes);

  if (!routes.length) {
    return res.status(404).json({
      error: 'Эвристические маршруты временно недоступны. Попробуйте позже.',
      availableDirections: demoDirections
    });
  }

  console.log('SEARCH before calculateBofa', routes.length);
  const rankedBase = calculateBofa(routes, weights, method);
  console.log('SEARCH after calculateBofa', rankedBase.length);

  const ranked = rankedBase
    .map((route, idx) => ({ ...route, __idx: idx }))
    .sort((a, b) => {
      const pa = getDisplayPriority(a);
      const pb = getDisplayPriority(b);
      if (pa !== pb) return pa - pb;
      return a.__idx - b.__idx;
    })
    .map(({ __idx, ...route }) => route);

  const baseWithoutTheoretical = ranked.filter(r =>
    r.source !== 'theoretical-plane-manual' &&
    r.source !== 'theoretical-train-manual'
  );

  const theoreticalPlane = ranked.find(r => r.source === 'theoretical-plane-manual') || null;
  const theoreticalTrain = ranked.find(r => r.source === 'theoretical-train-manual') || null;

  const theoreticalPlaneMaxWinningPrice = theoreticalPlane
    ? findMaxWinningPrice(theoreticalPlane, baseWithoutTheoretical, weights, method)
    : null;

  const theoreticalTrainMaxWinningPrice = theoreticalTrain
    ? findMaxWinningPrice(theoreticalTrain, baseWithoutTheoretical, weights, method)
    : null;

  res.json({
    from,
    to,
    date: date || null,
    method,
    weights,
    bestRoute: ranked[0],
    routes: ranked,
    theoreticalPlaneMaxWinningPrice,
    theoreticalTrainMaxWinningPrice,
    availableDirections: demoDirections
  });
});

import { localGeocode } from './localDictionaryProvider.js';

function normalizeCity(city) {
  return String(city || '').trim().replace(/\s+/g, ' ');
}

function haversineKm(a, b) {
  const toRad = d => d * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function buildBase(distanceKm, speedKmh, roadCoef = 1.18) {
  const adjustedDistance = distanceKm * roadCoef;
  return {
    distanceKm: adjustedDistance,
    timeHours: adjustedDistance / speedKmh
  };
}

function round1(v) {
  return Number(v.toFixed(1));
}

function estimateCarCost(distanceKm) {
  return Math.round(distanceKm * 6.5);
}

function estimateRailCost(distanceKm) {
  return Math.round(distanceKm * 2.6);
}

function estimateBusCost(distanceKm) {
  return Math.round(distanceKm * 2.1);
}

function cityHasAny(city, variants) {
  const value = normalizeCity(city).toLowerCase();
  return variants.map(v => v.toLowerCase()).includes(value);
}

function getTransportRules(from, to) {
  const rules = {
    allowCar: true,
    allowTrain: true,
    allowBus: true,
    allowPlaneHeuristic: true
  };

  const touchesKaliningrad =
    cityHasAny(from, ['Калининград']) || cityHasAny(to, ['Калининград']);

  if (touchesKaliningrad) {
    rules.allowTrain = false;
    rules.allowBus = false;
  }

  const touchesSukhum =
    cityHasAny(from, ['Сухум', 'Сухуми']) || cityHasAny(to, ['Сухум', 'Сухуми']);

  if (touchesSukhum) {
    rules.allowTrain = false;
  }

  return rules;
}

export async function localRoute(from, to) {
  const fromGeo = localGeocode(from);
  const toGeo = localGeocode(to);

  if (!fromGeo || !toGeo) {
    throw new Error('Local route not available for these cities');
  }

  const straightKm = haversineKm(
    { lat: fromGeo.lat, lon: fromGeo.lon },
    { lat: toGeo.lat, lon: toGeo.lon }
  );

  const carBase = buildBase(straightKm, 70, 1.18);
  const railBase = buildBase(straightKm, 85, 1.12);
  const busBase = buildBase(straightKm, 62, 1.16);

  const rules = getTransportRules(from, to);
  const routes = [];

  if (rules.allowCar) {
    routes.push({
      id: 'local-car-route',
      title: 'Автомобильный маршрут (локальный)',
      source: 'local-dictionary',
      transportChain: ['car'],
      totalDistanceKm: round1(carBase.distanceKm),
      totalTimeHours: round1(carBase.timeHours),
      totalCostRub: estimateCarCost(carBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3,
      notes: `Маршрут рассчитан локально по словарю городов: ${fromGeo.title} → ${toGeo.title}.`
    });
  }

  if (rules.allowTrain) {
    routes.push({
      id: 'local-rail-like-route',
      title: 'Маршрут через вокзал',
      source: 'local-heuristic',
      transportChain: ['train'],
      totalDistanceKm: round1(railBase.distanceKm),
      totalTimeHours: round1(railBase.timeHours),
      totalCostRub: estimateRailCost(railBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Высокая',
      safetyScore: 4,
      notes: 'Локальный эвристический ж/д-вариант на основе словаря городов.'
    });
  }

  if (rules.allowBus) {
    routes.push({
      id: 'local-bus-like-route',
      title: 'Маршрут через автовокзал',
      source: 'local-heuristic',
      transportChain: ['bus'],
      totalDistanceKm: round1(busBase.distanceKm),
      totalTimeHours: round1(busBase.timeHours),
      totalCostRub: estimateBusCost(busBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3,
      notes: 'Локальный эвристический автобусный вариант на основе словаря городов.'
    });
  }

  if (rules.allowPlaneHeuristic) {
    routes.push({
      id: 'local-flight-like-route',
      title: 'Подъезд к аэропорту + перелётная логика',
      source: 'local-heuristic',
      transportChain: ['plane'],
      totalDistanceKm: round1(straightKm),
      totalTimeHours: round1((straightKm / 650) + 1.2),
      totalCostRub: Math.round(straightKm * 4.5 + 3500),
      transfers: 0,
      safetyLabel: 'Очень высокая',
      safetyScore: 5,
      notes: 'Локальный эвристический авиамаршрут на основе словаря городов.'
    });
  }

  return routes;
}

const DGIS_API_KEY = process.env.DGIS_API_KEY;

function requireKey() {
  if (!DGIS_API_KEY) {
    throw new Error('DGIS_API_KEY is not configured');
  }
}

function norm(value) {
  return String(value || '').trim();
}

export async function dgisSuggest(query) {
  requireKey();

  const q = norm(query);
  if (!q || q.length < 3) return [];

  const url = new URL('https://catalog.api.2gis.com/3.0/suggests');
  url.searchParams.set('q', q);
  url.searchParams.set('location', '37.620393,55.753960');
  url.searchParams.set('key', DGIS_API_KEY);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`2GIS suggest failed: ${res.status}`);
  }

  const data = await res.json();
  const items = Array.isArray(data?.result?.items) ? data.result.items : [];

  return items.slice(0, 8).map(item => ({
    title: item?.full_name || item?.name || '',
    subtitle: item?.address_name || '2GIS',
    kind: item?.type || '2gis'
  }));
}

export async function dgisGeocode(city) {
  requireKey();

  const q = norm(city);
  const url = new URL('https://catalog.api.2gis.com/3.0/items/geocode');
  url.searchParams.set('q', q);
  url.searchParams.set('fields', 'items.point');
  url.searchParams.set('key', DGIS_API_KEY);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`2GIS geocode failed: ${res.status}`);
  }

  const data = await res.json();
  const item = data?.result?.items?.[0];
  const point = item?.point;

  if (!item || !point) {
    throw new Error(`2GIS geocode not found: ${city}`);
  }

  return {
    title: item?.full_name || item?.name || city,
    lat: point.lat,
    lon: point.lon
  };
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
  const value = String(city || '').trim().toLowerCase();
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

export async function dgisRoute(from, to) {
  const fromGeo = await dgisGeocode(from);
  const toGeo = await dgisGeocode(to);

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
      id: 'dgis-car-route',
      title: 'Автомобильный маршрут (2GIS)',
      source: 'live-2gis',
      transportChain: ['car'],
      totalDistanceKm: round1(carBase.distanceKm),
      totalTimeHours: round1(carBase.timeHours),
      totalCostRub: estimateCarCost(carBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3,
      notes: `Маршрут рассчитан через 2GIS по координатам: ${fromGeo.title} → ${toGeo.title}.`
    });
  }

  if (rules.allowTrain) {
    routes.push({
      id: 'dgis-rail-like-route',
      title: 'Маршрут через вокзал',
      source: 'live-2gis-heuristic',
      transportChain: ['train'],
      totalDistanceKm: round1(railBase.distanceKm),
      totalTimeHours: round1(railBase.timeHours),
      totalCostRub: estimateRailCost(railBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Высокая',
      safetyScore: 4,
      notes: 'Эвристический маршрут на базе 2GIS: базовое ж/д-плечо без учёта пользовательского времени до вокзала.'
    });
  }

  if (rules.allowBus) {
    routes.push({
      id: 'dgis-bus-like-route',
      title: 'Маршрут через автовокзал',
      source: 'live-2gis-heuristic',
      transportChain: ['bus'],
      totalDistanceKm: round1(busBase.distanceKm),
      totalTimeHours: round1(busBase.timeHours),
      totalCostRub: estimateBusCost(busBase.distanceKm),
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3,
      notes: 'Эвристический маршрут на базе 2GIS: базовое автобусное плечо без учёта пользовательского времени до автовокзала.'
    });
  }

  if (rules.allowPlaneHeuristic) {
    routes.push({
      id: 'dgis-flight-like-route',
      title: 'Подъезд к аэропорту + перелётная логика',
      source: 'live-2gis-heuristic',
      transportChain: ['plane'],
      totalDistanceKm: round1(straightKm),
      totalTimeHours: round1((straightKm / 650) + 1.2),
      totalCostRub: Math.round(straightKm * 4.5 + 3500),
      transfers: 0,
      safetyLabel: 'Очень высокая',
      safetyScore: 5,
      notes: 'Эвристический авиамаршрут на базе 2GIS: базовое авиаплечо без учёта пользовательского времени до аэропорта.'
    });
  }

  return routes;
}

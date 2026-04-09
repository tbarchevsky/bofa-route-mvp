const YANDEX_API_KEY = process.env.YANDEX_API_KEY;

function normalizeCity(city) {
  return String(city || '').trim().replace(/\s+/g, ' ');
}

async function geocodeRaw(query, results = 5) {
  if (!YANDEX_API_KEY) {
    throw new Error('YANDEX_API_KEY is not configured');
  }

  const q = encodeURIComponent(normalizeCity(query));
  const url = `https://geocode-maps.yandex.ru/v1/?apikey=${YANDEX_API_KEY}&geocode=${q}&lang=ru_RU&format=json&results=${results}`;

  const res = await fetch(url);

  if (res.status === 429) {
    throw new Error('Yandex rate limit 429');
  }

  if (!res.ok) {
    throw new Error(`Geocoder request failed: ${res.status}`);
  }

  return res.json();
}

async function geocodeCity(city) {
  const data = await geocodeRaw(city, 1);
  const members = data?.response?.GeoObjectCollection?.featureMember || [];
  if (!members.length) {
    throw new Error(`City not found: ${city}`);
  }

  const geo = members[0]?.GeoObject;
  const pos = geo?.Point?.pos;
  if (!pos) {
    throw new Error(`No coordinates for: ${city}`);
  }

  const [lon, lat] = pos.split(' ').map(Number);
  const meta = geo?.metaDataProperty?.GeocoderMetaData;
  const address = meta?.Address?.formatted || geo?.name || city;

  return { lon, lat, address };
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

export async function getCitySuggestions(query) {
  if (!query || query.trim().length < 2) return [];

  try {
    const data = await geocodeRaw(query, 5);
    const members = data?.response?.GeoObjectCollection?.featureMember || [];

    return members.map(item => {
      const geo = item?.GeoObject;
      const meta = geo?.metaDataProperty?.GeocoderMetaData;
      return {
        title: meta?.Address?.formatted || geo?.name || '',
        subtitle: geo?.description || '',
        kind: meta?.kind || 'other'
      };
    });
  } catch (err) {
    if (String(err.message).includes('429')) {
      return [];
    }
    throw err;
  }
}

export async function getGroundRoutes(from, to) {
  try {
    const fromCoords = await geocodeCity(from);
    const toCoords = await geocodeCity(to);

    const straightKm = haversineKm(fromCoords, toCoords);

    const carBase = buildBase(straightKm, 70, 1.18);
    const railBase = buildBase(straightKm, 85, 1.12);
    const busBase = buildBase(straightKm, 62, 1.16);

    const rules = getTransportRules(from, to);
    const routes = [];

    if (rules.allowCar) {
      routes.push({
        id: 'live-car-route',
        title: 'Автомобильный маршрут (live геокодинг)',
        source: 'live-yandex',
        transportChain: ['car'],
        totalDistanceKm: round1(carBase.distanceKm),
        totalTimeHours: round1(carBase.timeHours),
        totalCostRub: estimateCarCost(carBase.distanceKm),
        transfers: 0,
        safetyLabel: 'Средняя',
        safetyScore: 3,
        notes: `Маршрут рассчитан на основе live-геокодинга городов: ${fromCoords.address} → ${toCoords.address}.`
      });
    }

    if (rules.allowTrain) {
      routes.push({
        id: 'live-rail-like-route',
        title: 'Маршрут через вокзал',
        source: 'live-yandex-heuristic',
        transportChain: ['train'],
        totalDistanceKm: round1(railBase.distanceKm),
        totalTimeHours: round1(railBase.timeHours),
        totalCostRub: estimateRailCost(railBase.distanceKm),
        transfers: 0,
        safetyLabel: 'Высокая',
        safetyScore: 4,
        notes: 'Эвристический live-вариант: базовое ж/д-плечо без учёта пользовательского времени до вокзала.'
      });
    }

    if (rules.allowBus) {
      routes.push({
        id: 'live-bus-like-route',
        title: 'Маршрут через автовокзал',
        source: 'live-yandex-heuristic',
        transportChain: ['bus'],
        totalDistanceKm: round1(busBase.distanceKm),
        totalTimeHours: round1(busBase.timeHours),
        totalCostRub: estimateBusCost(busBase.distanceKm),
        transfers: 0,
        safetyLabel: 'Средняя',
        safetyScore: 3,
        notes: 'Эвристический live-вариант: базовое автобусное плечо без учёта пользовательского времени до автовокзала.'
      });
    }

    if (rules.allowPlaneHeuristic) {
      routes.push({
        id: 'live-flight-access-route',
        title: 'Подъезд к аэропорту + перелётная логика',
        source: 'live-yandex-heuristic',
        transportChain: ['plane'],
        totalDistanceKm: round1(straightKm),
        totalTimeHours: round1((straightKm / 650) + 1.2),
        totalCostRub: Math.round(straightKm * 4.5 + 3500),
        transfers: 0,
        safetyLabel: 'Очень высокая',
        safetyScore: 5,
        notes: 'Эвристический live-вариант: базовое авиаплечо без учёта пользовательского времени до аэропорта.'
      });
    }

    return routes;
  } catch (err) {
    if (String(err.message).includes('429')) {
      return [];
    }
    throw err;
  }
}

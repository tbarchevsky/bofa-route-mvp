function normalizeCity(city) {
  return String(city || '').trim().toLowerCase();
}

const HUBS = [
  { key: 'москва', city: 'Москва', air: true, rail: true, road: true, transferHours: 2.5 },
  { key: 'санкт-петербург', city: 'Санкт-Петербург', air: true, rail: true, road: true, transferHours: 2.0 },
  { key: 'сочи', city: 'Сочи', air: true, rail: true, road: true, transferHours: 1.5 },
  { key: 'казань', city: 'Казань', air: true, rail: true, road: true, transferHours: 1.8 },
  { key: 'екатеринбург', city: 'Екатеринбург', air: true, rail: true, road: true, transferHours: 2.0 },
  { key: 'новосибирск', city: 'Новосибирск', air: true, rail: true, road: true, transferHours: 2.2 },
  { key: 'минеральные воды', city: 'Минеральные Воды', air: true, rail: true, road: true, transferHours: 1.7 },
  { key: 'калининград', city: 'Калининград', air: true, rail: false, road: false, transferHours: 1.8 }
];

function safetyLabel(score) {
  if (score >= 4.5) return 'Очень высокая';
  if (score >= 3.5) return 'Высокая';
  if (score >= 2.5) return 'Средняя';
  if (score >= 1.5) return 'Ниже средней';
  return 'Низкая';
}

async function safeCall(fn, ...args) {
  try {
    const result = await fn(...args);
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

function pickBest(routes, allowedFirstModes = []) {
  const filtered = routes.filter(r => {
    const firstMode = r?.transportChain?.[0];
    return allowedFirstModes.length ? allowedFirstModes.includes(firstMode) : true;
  });

  if (!filtered.length) return null;

  return filtered.sort((a, b) => {
    const aCost = Number(a.totalCostRub || 0);
    const bCost = Number(b.totalCostRub || 0);
    if (aCost !== bCost) return aCost - bCost;

    const aTime = Number(a.totalTimeHours || 0);
    const bTime = Number(b.totalTimeHours || 0);
    return aTime - bTime;
  })[0];
}

function routeHasRealtime(route) {
  const src = String(route?.source || '');
  return src === 'travelpayouts-data' || src === 'live-yandex';
}

function composeRoute(title, legs, pathCities, transferHours) {
  const totalTimeHours = Number(
    (legs.reduce((s, l) => s + Number(l.totalTimeHours || 0), 0) + transferHours).toFixed(1)
  );

  const totalCostRub = Math.round(
    legs.reduce((s, l) => s + Number(l.totalCostRub || 0), 0)
  );

  const avgSafety =
    legs.reduce((s, l) => s + Number(l.safetyScore || 3), 0) / Math.max(1, legs.length);

  const realtimePenalty = legs.every(routeHasRealtime) ? 0 : 0.2;
  const transferPenalty = Math.min(0.6, (legs.length - 1) * 0.18);
  const safetyScore = Math.max(
    1,
    Math.min(5, Number((avgSafety - realtimePenalty - transferPenalty).toFixed(1)))
  );

  return {
    id: `intermodal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    source: 'composite-intermodal',
    transportChain: legs.flatMap(l => l.transportChain || []),
    pathCities,
    totalDistanceKm: Number(
      legs.reduce((s, l) => s + Number(l.totalDistanceKm || 0), 0).toFixed(1)
    ),
    totalTimeHours,
    totalCostRub,
    transfers: Math.max(0, legs.length - 1),
    safetyLabel: safetyLabel(safetyScore),
    safetyScore,
    isRealtime: false,
    realtimeLevel: 'partial',
    bookingUrl: legs.find(l => l.bookingUrl)?.bookingUrl || null,
    notes: `Интермодальный маршрут. Количество пересадок: ${Math.max(0, legs.length - 1)}. Буфер пересадок: ${transferHours.toFixed(1)} ч. Ж/д-данные в составных сценариях ограничены расписанием / не real-time.`,
    legs: legs.map(l => ({
      title: l.title,
      source: l.source,
      mode: (l.transportChain || []).join(' + '),
      timeHours: l.totalTimeHours,
      costRub: l.totalCostRub,
      distanceKm: l.totalDistanceKm || 0
    }))
  };
}

function dedupeRoutes(routes) {
  const seen = new Set();
  return routes.filter(route => {
    const key = [
      route.title,
      route.totalCostRub,
      route.totalTimeHours,
      (route.transportChain || []).join('>'),
      (route.pathCities || []).join('>')
    ].join('|');

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isReasonable(route) {
  const t = Number(route.totalTimeHours || 0);
  const c = Number(route.totalCostRub || 0);
  const transfers = Number(route.transfers || 0);
  const legsCount = (route.transportChain || []).length;

  if (t > 80) return false;
  if (c > 70000) return false;
  if (transfers > 3) return false;
  if (legsCount < 2) return false;

  return true;
}

function isLogicalComposite(route, from, to, directGroundRoute = null) {
  const chain = route.transportChain || [];
  const legs = route.legs || [];
  const cities = (route.pathCities || []).map(normalizeCity);
  const fromKey = normalizeCity(from);
  const toKey = normalizeCity(to);

  if (!cities.length) return false;
  if (cities[0] !== fromKey) return false;
  if (cities[cities.length - 1] !== toKey) return false;

  for (let i = 1; i < cities.length; i++) {
    if (cities[i] === cities[i - 1]) return false;
  }

  if (chain.length >= 4) return false;
  if (route.transfers > 2) return false;

  const lastLeg = legs[legs.length - 1];
  if (lastLeg) {
    const lastMode = String(lastLeg.mode || '').toLowerCase();
    const lastDistance = Number(lastLeg.distanceKm || 0);

    if (lastMode.includes('car') && lastDistance > 250) return false;
    if (lastMode.includes('bus') && lastDistance > 180) return false;
  }

  const carLegs = legs.filter(l => String(l.mode || '').toLowerCase().includes('car'));
  const totalCarDistance = carLegs.reduce((s, l) => s + Number(l.distanceKm || 0), 0);
  if (totalCarDistance > 350) return false;

  const planeCount = chain.filter(x => x === 'plane').length;
  if (planeCount >= 2 && chain.includes('car') && totalCarDistance > 120) return false;

  if (directGroundRoute) {
    const directTime = Number(directGroundRoute.totalTimeHours || 0);
    const directCost = Number(directGroundRoute.totalCostRub || 0);

    if (directTime > 0 && route.totalTimeHours >= directTime * 0.95 && route.transfers >= 1) {
      return false;
    }

    if (directCost > 0 && route.totalCostRub >= directCost * 1.35 && route.transfers >= 1) {
      return false;
    }
  }

  return true;
}

export async function buildIntermodalRoutes({
  from,
  to,
  access = {},
  getRailRoutes,
  getFlightRoutes,
  getGroundRoutes
}) {
  const fromKey = normalizeCity(from);
  const toKey = normalizeCity(to);

  if (!fromKey || !toKey || fromKey === toKey) {
    return [];
  }

  const routes = [];

  const directGround = pickBest(await safeCall(getGroundRoutes, from, to, access), ['car']);

  for (const hubA of HUBS) {
    if (hubA.key === fromKey || hubA.key === toKey) continue;

    const roadToA = hubA.road
      ? pickBest(await safeCall(getGroundRoutes, from, hubA.city, access), ['car'])
      : null;

    const railToA = hubA.rail
      ? pickBest(await safeCall(getRailRoutes, from, hubA.city, access), ['train'])
      : null;

    const flightToA = hubA.air
      ? pickBest(await safeCall(getFlightRoutes, from, hubA.city, access), ['plane'])
      : null;

    const roadFromA = hubA.road
      ? pickBest(await safeCall(getGroundRoutes, hubA.city, to, access), ['car'])
      : null;

    const railFromA = hubA.rail
      ? pickBest(await safeCall(getRailRoutes, hubA.city, to, access), ['train'])
      : null;

    const flightFromA = hubA.air
      ? pickBest(await safeCall(getFlightRoutes, hubA.city, to, access), ['plane'])
      : null;

    const candidates = [];

    if (railToA && flightFromA) {
      candidates.push(composeRoute(
        `Ж/д + авиаперелёт через ${hubA.city}`,
        [railToA, flightFromA],
        [from, hubA.city, to],
        hubA.transferHours
      ));
    }

    if (roadToA && flightFromA) {
      candidates.push(composeRoute(
        `Автомобиль + авиаперелёт через ${hubA.city}`,
        [roadToA, flightFromA],
        [from, hubA.city, to],
        hubA.transferHours
      ));
    }

    if (flightToA && railFromA) {
      candidates.push(composeRoute(
        `Авиаперелёт + ж/д через ${hubA.city}`,
        [flightToA, railFromA],
        [from, hubA.city, to],
        hubA.transferHours
      ));
    }

    if (flightToA && roadFromA) {
      candidates.push(composeRoute(
        `Авиаперелёт + автомобиль через ${hubA.city}`,
        [flightToA, roadFromA],
        [from, hubA.city, to],
        hubA.transferHours
      ));
    }

    for (const hubB of HUBS) {
      if (hubB.key === fromKey || hubB.key === toKey || hubB.key === hubA.key) continue;
      if (!hubA.air || !hubB.air) continue;

      const flightAtoB = pickBest(
        await safeCall(getFlightRoutes, hubA.city, hubB.city, access),
        ['plane']
      );

      if (!flightAtoB) continue;

      const roadFromB = hubB.road
        ? pickBest(await safeCall(getGroundRoutes, hubB.city, to, access), ['car'])
        : null;

      const railFromB = hubB.rail
        ? pickBest(await safeCall(getRailRoutes, hubB.city, to, access), ['train'])
        : null;

      const flightFromB = hubB.air
        ? pickBest(await safeCall(getFlightRoutes, hubB.city, to, access), ['plane'])
        : null;

      const transferBuffer = hubA.transferHours + hubB.transferHours;

      if (roadToA && flightAtoB && railFromB) {
        candidates.push(composeRoute(
          `Автомобиль + авиаперелёт + ж/д через ${hubA.city} и ${hubB.city}`,
          [roadToA, flightAtoB, railFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (railToA && flightAtoB && roadFromB) {
        candidates.push(composeRoute(
          `Ж/д + авиаперелёт + автомобиль через ${hubA.city} и ${hubB.city}`,
          [railToA, flightAtoB, roadFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (railToA && flightAtoB && railFromB) {
        candidates.push(composeRoute(
          `Ж/д + авиаперелёт + ж/д через ${hubA.city} и ${hubB.city}`,
          [railToA, flightAtoB, railFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (roadToA && flightAtoB && roadFromB) {
        candidates.push(composeRoute(
          `Автомобиль + авиаперелёт + автомобиль через ${hubA.city} и ${hubB.city}`,
          [roadToA, flightAtoB, roadFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (flightToA && flightAtoB && railFromB) {
        candidates.push(composeRoute(
          `Авиаперелёт + авиаперелёт + ж/д через ${hubA.city} и ${hubB.city}`,
          [flightToA, flightAtoB, railFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (flightToA && flightAtoB && roadFromB) {
        candidates.push(composeRoute(
          `Авиаперелёт + авиаперелёт + автомобиль через ${hubA.city} и ${hubB.city}`,
          [flightToA, flightAtoB, roadFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (railToA && flightAtoB && flightFromB) {
        candidates.push(composeRoute(
          `Ж/д + авиаперелёт + авиаперелёт через ${hubA.city} и ${hubB.city}`,
          [railToA, flightAtoB, flightFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }

      if (roadToA && flightAtoB && flightFromB) {
        candidates.push(composeRoute(
          `Автомобиль + авиаперелёт + авиаперелёт через ${hubA.city} и ${hubB.city}`,
          [roadToA, flightAtoB, flightFromB],
          [from, hubA.city, hubB.city, to],
          transferBuffer
        ));
      }
    }

    for (const c of candidates) {
      if (isReasonable(c) && isLogicalComposite(c, from, to, directGround)) {
        console.log('INTERMODAL candidate accepted:', c.title, c.pathCities, c.transportChain);
        routes.push(c);
      } else {
        console.log('INTERMODAL candidate rejected:', c.title, c.pathCities, c.transportChain);
      }
    }
  }

  return dedupeRoutes(routes)
    .sort((a, b) => {
      const aPenalty = (Number(a.transfers || 0) * 800) + ((a.transportChain || []).length * 250);
      const bPenalty = (Number(b.transfers || 0) * 800) + ((b.transportChain || []).length * 250);

      const aScore = Number(a.totalCostRub || 0) + Number(a.totalTimeHours || 0) * 280 + aPenalty;
      const bScore = Number(b.totalCostRub || 0) + Number(b.totalTimeHours || 0) * 280 + bPenalty;
      return aScore - bScore;
    })
    .slice(0, 5);
}

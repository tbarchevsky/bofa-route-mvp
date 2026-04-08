function normalizeCity(city) {
  return String(city || '').trim().toLowerCase();
}

const HUBS = [
  { key: 'москва', city: 'Москва', transferHours: 2.5 },
  { key: 'санкт-петербург', city: 'Санкт-Петербург', transferHours: 2.0 },
  { key: 'сочи', city: 'Сочи', transferHours: 1.5 }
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

function buildCompositeTitle(kind, hubCity) {
  if (kind === 'rail-flight') return `Ж/д + авиаперелёт через ${hubCity}`;
  if (kind === 'road-flight') return `Автомобиль + авиаперелёт через ${hubCity}`;
  if (kind === 'flight-rail') return `Авиаперелёт + ж/д через ${hubCity}`;
  return `Составной маршрут через ${hubCity}`;
}

function buildCompositeRoute(first, second, hub, kind) {
  const firstScore = Number(first.safetyScore || 3);
  const secondScore = Number(second.safetyScore || 3);

  const safetyScore = Math.max(
    1,
    Math.min(5, Number((((firstScore + secondScore) / 2) - 0.2).toFixed(1)))
  );

  const totalTimeHours = Number((
    Number(first.totalTimeHours || 0) +
    Number(second.totalTimeHours || 0) +
    Number(hub.transferHours || 0)
  ).toFixed(1));

  const totalCostRub =
    Math.round(Number(first.totalCostRub || 0) + Number(second.totalCostRub || 0));

  const transfers = Number(first.transfers || 0) + Number(second.transfers || 0) + 1;

  const title = buildCompositeTitle(kind, hub.city);
  const notes = [
    `Интермодальный маршрут через ${hub.city}.`,
    `Пересадка между плечами учтена с буфером ${hub.transferHours} ч.`,
    'Данные по ж/д части ограничены расписанием / не real-time.'
  ].join(' ');

  return {
    id: `intermodal-${kind}-${normalizeCity(hub.city)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    source: 'composite-intermodal',
    transportChain: [
      ...(first.transportChain || []),
      ...(second.transportChain || [])
    ],
    totalDistanceKm: Number(
      (
        Number(first.totalDistanceKm || 0) +
        Number(second.totalDistanceKm || 0)
      ).toFixed(1)
    ),
    totalTimeHours,
    totalCostRub,
    transfers,
    safetyLabel: safetyLabel(safetyScore),
    safetyScore,
    isRealtime: false,
    realtimeLevel: 'partial',
    bookingUrl: second.bookingUrl || first.bookingUrl || null,
    notes,
    legs: [
      {
        title: first.title,
        source: first.source,
        mode: (first.transportChain || []).join(' + '),
        timeHours: first.totalTimeHours,
        costRub: first.totalCostRub
      },
      {
        title: second.title,
        source: second.source,
        mode: (second.transportChain || []).join(' + '),
        timeHours: second.totalTimeHours,
        costRub: second.totalCostRub
      }
    ]
  };
}

function dedupeRoutes(routes) {
  const seen = new Set();
  return routes.filter(route => {
    const key = [
      route.title,
      route.totalCostRub,
      route.totalTimeHours,
      (route.transportChain || []).join('>')
    ].join('|');

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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

  for (const hub of HUBS) {
    if (hub.key === fromKey || hub.key === toKey) continue;

    const railToHub = pickBest(
      await safeCall(getRailRoutes, from, hub.city, access),
      ['train']
    );

    const roadToHub = pickBest(
      await safeCall(getGroundRoutes, from, hub.city, access),
      ['car', 'bus']
    );

    const flightFromHub = pickBest(
      await safeCall(getFlightRoutes, hub.city, to),
      ['plane']
    );

    const flightToHub = pickBest(
      await safeCall(getFlightRoutes, from, hub.city),
      ['plane']
    );

    const railFromHub = pickBest(
      await safeCall(getRailRoutes, hub.city, to, access),
      ['train']
    );

    if (railToHub && flightFromHub) {
      routes.push(buildCompositeRoute(railToHub, flightFromHub, hub, 'rail-flight'));
    }

    if (roadToHub && flightFromHub) {
      routes.push(buildCompositeRoute(roadToHub, flightFromHub, hub, 'road-flight'));
    }

    if (flightToHub && railFromHub) {
      routes.push(buildCompositeRoute(flightToHub, railFromHub, hub, 'flight-rail'));
    }
  }

  return dedupeRoutes(routes).sort((a, b) => {
    const aScore = Number(a.totalCostRub || 0) + Number(a.totalTimeHours || 0) * 300;
    const bScore = Number(b.totalCostRub || 0) + Number(b.totalTimeHours || 0) * 300;
    return aScore - bScore;
  }).slice(0, 6);
}

function normalizeCity(city) {
  return String(city || '').trim().toLowerCase();
}

const railCityMap = {
  'санкт-петербург': {
    city: 'Санкт-Петербург',
    stationName: 'Санкт-Петербург-Главный',
    stationId: 'spb-main'
  },
  'москва': {
    city: 'Москва',
    stationName: 'Москва',
    stationId: 'moscow-main'
  },
  'сочи': {
    city: 'Сочи',
    stationName: 'Сочи',
    stationId: 'sochi'
  },
  'казань': {
    city: 'Казань',
    stationName: 'Казань',
    stationId: 'kazan'
  },
  'екатеринбург': {
    city: 'Екатеринбург',
    stationName: 'Екатеринбург',
    stationId: 'ekb'
  }
};

const railTemplates = {
  'санкт-петербург|москва': { hours: 4.2, price: 4200, transfers: 0 },
  'москва|санкт-петербург': { hours: 4.2, price: 4200, transfers: 0 },
  'москва|сочи': { hours: 23, price: 6200, transfers: 0 },
  'сочи|москва': { hours: 23, price: 6200, transfers: 0 },
  'санкт-петербург|сочи': { hours: 35, price: 7800, transfers: 0 },
  'сочи|санкт-петербург': { hours: 35, price: 7800, transfers: 0 },
  'москва|казань': { hours: 11.5, price: 3900, transfers: 0 },
  'казань|москва': { hours: 11.5, price: 3900, transfers: 0 }
};

function isForbiddenRailDirection(from, to) {
  const f = normalizeCity(from);
  const t = normalizeCity(to);

  const touchesKaliningrad = f === 'калининград' || t === 'калининград';
  const touchesSukhum = ['сухум', 'сухуми'].includes(f) || ['сухум', 'сухуми'].includes(t);

  if (touchesKaliningrad) return true;
  if (touchesSukhum) return true;

  return false;
}

function buildTutuUrl(fromStation, toStation) {
  const from = encodeURIComponent(fromStation.stationName);
  const to = encodeURIComponent(toStation.stationName);
  return `https://www.tutu.ru/poezda/rasp_d.php?nnst1=${from}&nnst2=${to}`;
}

export async function getRailRoutes(from, to, options = {}) {
  const f = normalizeCity(from);
  const t = normalizeCity(to);

  if (isForbiddenRailDirection(f, t)) {
    return [];
  }

  const fromStation = railCityMap[f];
  const toStation = railCityMap[t];

  if (!fromStation || !toStation) {
    return [];
  }

  const template = railTemplates[`${f}|${t}`];
  if (!template) {
    return [];
  }

  const stationAccessHours = (Number(options.stationAccessMinutes) || 0) / 60;
  const stationInsideHours = (Number(options.stationInsideMinutes) || 0) / 60;

  return [
    {
      id: `rail-${f}-${t}`,
      title: 'Ж/д маршрут',
      source: 'tutu-schedule',
      transportChain: ['train'],
      totalDistanceKm: 0,
      totalTimeHours: Number((template.hours + stationAccessHours + stationInsideHours).toFixed(1)),
      totalCostRub: template.price,
      transfers: template.transfers,
      safetyLabel: 'Высокая',
      safetyScore: 4,
      isRealtime: false,
      bookingUrl: buildTutuUrl(fromStation, toStation),
      notes: 'Ж/д данные ограничены расписанием / не real-time'
    }
  ];
}

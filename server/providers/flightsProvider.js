const API_TOKEN = process.env.TRAVELPAYOUTS_API_TOKEN;

function iataFromCity(city) {
  const map = {
    'москва': 'MOW',
    'санкт-петербург': 'LED',
    'сочи': 'AER',
    'казань': 'KZN',
    'екатеринбург': 'SVX',
    'новосибирск': 'OVB',
    'краснодар': 'KRR',
    'минеральные воды': 'MRV',
    'калининград': 'KGD',
    'самара': 'KUF',
    'уфа': 'UFA',
    'тюмень': 'TJM'
  };

  const key = String(city || '').trim().toLowerCase();
  return map[key] || null;
}

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function toRub(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function normalizeFlight(item, fromCode, toCode) {
  const price = toRub(item?.value ?? item?.price);
  if (!price) return null;

  return {
    id: `tp-${fromCode}-${toCode}-${item.depart_date || 'na'}-${price}`,
    title: 'Авиаперелёт',
    source: 'travelpayouts-data',
    transportChain: ['plane'],
    totalDistanceKm: 0,
    totalTimeHours: 3.5,
    totalCostRub: price,
    transfers: 0,
    safetyLabel: 'Очень высокая',
    safetyScore: 5,
    notes: `Данные Travelpayouts Data API. Вылет: ${item.depart_date || 'не указан'}.`
  };
}

export async function getFlightRoutes(from, to) {
  if (!API_TOKEN) {
    throw new Error('TRAVELPAYOUTS_API_TOKEN is not configured');
  }

  const fromCode = iataFromCity(from);
  const toCode = iataFromCity(to);

  if (!fromCode || !toCode) {
    return [];
  }

  const departureDate = tomorrowISO();

  const url = new URL('https://api.travelpayouts.com/aviasales/v3/prices_for_dates');
  url.searchParams.set('origin', fromCode);
  url.searchParams.set('destination', toCode);
  url.searchParams.set('departure_at', departureDate);
  url.searchParams.set('currency', 'rub');
  url.searchParams.set('sorting', 'price');
  url.searchParams.set('limit', '30');
  url.searchParams.set('one_way', 'true');
  url.searchParams.set('direct', 'false');
  url.searchParams.set('token', API_TOKEN);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Travelpayouts request failed: ${res.status}`);
  }

  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : [];

  return list
    .map(item => normalizeFlight(item, fromCode, toCode))
    .filter(Boolean);
}

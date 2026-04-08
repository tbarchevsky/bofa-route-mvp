import { Router } from 'express';
import { getDemoRoutes } from './providers/demoProvider.js';
import { getGroundRoutes, getCitySuggestions } from './providers/groundProvider.js';
import { getFlightRoutes } from './providers/flightsProvider.js';
import { getRailRoutes } from './providers/railProvider.js';
import { calculateBofa } from './services/bofa.js';
import { normalizeWeights } from './services/normalize.js';
import { buildIntermodalRoutes } from './services/intermodal.js';

export const router = Router();

const demoDirections = [
  { from: 'Санкт-Петербург', to: 'Сухум' },
  { from: 'Санкт-Петербург', to: 'Сухуми' },
  { from: 'Москва', to: 'Сочи' },
  { from: 'Санкт-Петербург', to: 'Москва' }
];

router.get('/providers', (req, res) => {
  const hasYandex = !!process.env.YANDEX_API_KEY;
  const hasTravelpayouts = !!process.env.TRAVELPAYOUTS_API_TOKEN;

  res.json({
    providers: [
      { name: 'Наземные маршруты Yandex', mode: hasYandex ? 'live' : 'demo' },
      { name: 'Подсказки городов', mode: hasYandex ? 'live' : 'demo' },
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

    const suggestions = await getCitySuggestions(q);
    res.json({ suggestions });
  } catch (err) {
    console.log('Suggest unavailable:', err.message);
    res.json({ suggestions: [] });
  }
});

router.post('/search', async (req, res) => {
  const {
    from,
    to,
    date,
    method = 'numeric',
    rawWeights = { cost: 0.4, time: 0.3, safety: 0.2, transfers: 0.1 },
    access = {}
  } = req.body;

  if (!from || !to) {
    return res.status(400).json({ error: 'Нужно указать оба города.' });
  }

  if (from === to) {
    return res.status(400).json({ error: 'Города отправления и назначения не должны совпадать.' });
  }

  const weights = normalizeWeights(rawWeights);
  let routes = [];

  try {
    const liveGroundRoutes = await getGroundRoutes(from, to, access);
    routes.push(...liveGroundRoutes);
  } catch (err) {
    console.log('Live ground provider unavailable:', err.message);
  }

  try {
    const flightRoutes = await getFlightRoutes(from, to);
    routes.push(...flightRoutes);
  } catch (err) {
    console.log('Flight provider unavailable:', err.message);
  }

  try {
    const railRoutes = await getRailRoutes(from, to, access);
    routes.push(...railRoutes);
  } catch (err) {
    console.log('Rail provider unavailable:', err.message);
  }

  try {
    const intermodalRoutes = await buildIntermodalRoutes({
      from,
      to,
      access,
      getRailRoutes,
      getFlightRoutes,
      getGroundRoutes
    });
    routes.push(...intermodalRoutes);
  } catch (err) {
    console.log('Intermodal provider unavailable:', err.message);
  }

  const demoRoutes = getDemoRoutes(from, to, date);
  routes.push(...demoRoutes);

  if (!routes.length) {
    return res.status(404).json({
      error: 'Маршруты не найдены.',
      availableDirections: demoDirections
    });
  }

  const ranked = calculateBofa(routes, weights, method);

  res.json({
    from,
    to,
    date: date || null,
    method,
    weights,
    bestRoute: ranked[0],
    routes: ranked,
    availableDirections: demoDirections
  });
});

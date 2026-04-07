const demoData = {
  'Санкт-Петербург|Сухум': [
    {
      id: 'r1',
      title: 'Самолёт через Москву',
      source: 'demo',
      transportChain: ['plane', 'plane'],
      totalDistanceKm: 2300,
      totalTimeHours: 7.3,
      totalCostRub: 23000,
      transfers: 1,
      safetyLabel: 'Очень высокая',
      safetyScore: 5
    },
    {
      id: 'r2',
      title: 'Самолёт + автобус через Сочи',
      source: 'demo',
      transportChain: ['plane', 'bus'],
      totalDistanceKm: 2080,
      totalTimeHours: 10.9,
      totalCostRub: 10000,
      transfers: 1,
      safetyLabel: 'Высокая',
      safetyScore: 4
    },
    {
      id: 'r3',
      title: 'Прямой поезд',
      source: 'demo',
      transportChain: ['train'],
      totalDistanceKm: 2655,
      totalTimeHours: 58.4,
      totalCostRub: 6562,
      transfers: 0,
      safetyLabel: 'Высокая',
      safetyScore: 4
    },
    {
      id: 'r4',
      title: 'Поезд + автобус через Адлер',
      source: 'demo',
      transportChain: ['train', 'bus'],
      totalDistanceKm: 2630,
      totalTimeHours: 41.7,
      totalCostRub: 7000,
      transfers: 1,
      safetyLabel: 'Средняя',
      safetyScore: 3
    },
    {
      id: 'r5',
      title: 'Попутка',
      source: 'demo',
      transportChain: ['car'],
      totalDistanceKm: 2480,
      totalTimeHours: 30,
      totalCostRub: 8000,
      transfers: 0,
      safetyLabel: 'Низкая',
      safetyScore: 1
    }
  ],
  'Санкт-Петербург|Сухуми': [
    {
      id: 'r1',
      title: 'Самолёт через Москву',
      source: 'demo',
      transportChain: ['plane', 'plane'],
      totalDistanceKm: 2300,
      totalTimeHours: 7.3,
      totalCostRub: 23000,
      transfers: 1,
      safetyLabel: 'Очень высокая',
      safetyScore: 5
    },
    {
      id: 'r2',
      title: 'Самолёт + автобус через Сочи',
      source: 'demo',
      transportChain: ['plane', 'bus'],
      totalDistanceKm: 2080,
      totalTimeHours: 10.9,
      totalCostRub: 10000,
      transfers: 1,
      safetyLabel: 'Высокая',
      safetyScore: 4
    },
    {
      id: 'r3',
      title: 'Прямой поезд',
      source: 'demo',
      transportChain: ['train'],
      totalDistanceKm: 2655,
      totalTimeHours: 58.4,
      totalCostRub: 6562,
      transfers: 0,
      safetyLabel: 'Высокая',
      safetyScore: 4
    }
  ],
  'Москва|Сочи': [
    {
      id: 'm1',
      title: 'Прямой самолёт',
      source: 'demo',
      transportChain: ['plane'],
      totalDistanceKm: 1380,
      totalTimeHours: 3.8,
      totalCostRub: 12000,
      transfers: 0,
      safetyLabel: 'Очень высокая',
      safetyScore: 5
    },
    {
      id: 'm2',
      title: 'Поезд',
      source: 'demo',
      transportChain: ['train'],
      totalDistanceKm: 1600,
      totalTimeHours: 23,
      totalCostRub: 6200,
      transfers: 0,
      safetyLabel: 'Высокая',
      safetyScore: 4
    },
    {
      id: 'm3',
      title: 'Автомобиль',
      source: 'demo',
      transportChain: ['car'],
      totalDistanceKm: 1620,
      totalTimeHours: 21,
      totalCostRub: 9000,
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3
    }
  ],
  'Санкт-Петербург|Москва': [
    {
      id: 'spb-mow-1',
      title: 'Сапсан',
      source: 'demo',
      transportChain: ['train'],
      totalDistanceKm: 635,
      totalTimeHours: 4.2,
      totalCostRub: 4200,
      transfers: 0,
      safetyLabel: 'Очень высокая',
      safetyScore: 5
    },
    {
      id: 'spb-mow-2',
      title: 'Самолёт',
      source: 'demo',
      transportChain: ['plane'],
      totalDistanceKm: 635,
      totalTimeHours: 1.5,
      totalCostRub: 6500,
      transfers: 0,
      safetyLabel: 'Очень высокая',
      safetyScore: 5
    },
    {
      id: 'spb-mow-3',
      title: 'Автомобиль',
      source: 'demo',
      transportChain: ['car'],
      totalDistanceKm: 705,
      totalTimeHours: 9,
      totalCostRub: 3500,
      transfers: 0,
      safetyLabel: 'Средняя',
      safetyScore: 3
    }
  ]
};

function normalizeCity(city) {
  return String(city || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function getDemoRoutes(from, to) {
  const key = `${normalizeCity(from)}|${normalizeCity(to)}`;
  return demoData[key] || [];
}

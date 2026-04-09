export const providerConfig = {
  suggest: [
    { name: 'yandex', metric: 'requests', softLimit: 950, enabled: true },
    { name: 'dgis', metric: 'requests', softLimit: 30, enabled: true },
    { name: 'geoapify', metric: 'credits', softLimit: 0, enabled: false }
  ],
  geocode: [
    { name: 'yandex', metric: 'requests', softLimit: 950, enabled: true },
    { name: 'dgis', metric: 'requests', softLimit: 30, enabled: true },
    { name: 'geoapify', metric: 'credits', softLimit: 0, enabled: false }
  ],
  route: [
    { name: 'yandex', metric: 'requests', softLimit: 950, enabled: true },
    { name: 'dgis', metric: 'requests', softLimit: 30, enabled: true },
    { name: 'geoapify', metric: 'credits', softLimit: 0, enabled: false }
  ]
};

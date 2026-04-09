import { executeWithFallback } from './providerManager.js';
import { getCache, setCache, makeCacheKey } from '../../cache/fileCache.js';

import { getCitySuggestions as yandexSuggest, getGroundRoutes as yandexRoute } from '../groundProvider.js';
import { dgisSuggest, dgisGeocode, dgisRoute } from './dgisProvider.js';
import { geoapifySuggest, geoapifyGeocode, geoapifyRoute } from './geoapifyProvider.js';
import { localSuggest, localGeocode } from './localDictionaryProvider.js';
import { localRoute } from './localRouteProvider.js';

const TTL = {
  suggest: 15 * 60 * 1000,
  geocode: 30 * 24 * 60 * 60 * 1000,
  route: 60 * 60 * 1000
};

export async function multiSuggest(query) {
  const key = makeCacheKey('suggest', { query });
  const cached = getCache(key);
  if (cached) return cached;

  const local = localSuggest(query);
  if (local.length) {
    setCache(key, local, TTL.suggest);
    return local;
  }

  try {
    const { result } = await executeWithFallback('suggest', {
      yandex: () => yandexSuggest(query),
      dgis: () => dgisSuggest(query),
      geoapify: () => geoapifySuggest(query)
    });

    setCache(key, result, TTL.suggest);
    return result;
  } catch (err) {
    console.log('multiSuggest unavailable:', err.message, err.details || [], err.status || []);
    return [];
  }
}

export async function multiRoute(from, to, access = {}) {
  const key = makeCacheKey('route', { from, to, access });
  const cached = getCache(key);
  if (cached) return cached;

  try {
    const local = await localRoute(from, to);
    setCache(key, local, TTL.route);
    return local;
  } catch {}

  try {
    const { result } = await executeWithFallback('route', {
      yandex: () => yandexRoute(from, to, access),
      dgis: () => dgisRoute(from, to, access),
      geoapify: () => geoapifyRoute(from, to, access)
    });

    setCache(key, result, TTL.route);
    return result;
  } catch (err) {
    console.log('multiRoute unavailable:', err.message, err.details || [], err.status || []);
    return [];
  }
}

export async function multiGeocode(city) {
  const key = makeCacheKey('geocode', { city });
  const cached = getCache(key);
  if (cached) return cached;

  const local = localGeocode(city);
  if (local) {
    setCache(key, local, TTL.geocode);
    return local;
  }

  try {
    const { result } = await executeWithFallback('geocode', {
      yandex: async () => {
        throw new Error('Yandex geocode bridge not extracted yet');
      },
      dgis: () => dgisGeocode(city),
      geoapify: () => geoapifyGeocode(city)
    });

    setCache(key, result, TTL.geocode);
    return result;
  } catch (err) {
    console.log('multiGeocode unavailable:', err.message, err.details || [], err.status || []);
    throw err;
  }
}

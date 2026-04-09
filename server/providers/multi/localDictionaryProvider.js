import fs from 'fs';
import path from 'path';

const FILE = path.resolve(process.cwd(), 'server/data/city-dictionary.json');

function readCities() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function norm(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ');
}

export function localSuggest(query) {
  const q = norm(query);
  if (!q || q.length < 2) return [];

  const cities = readCities();

  const matches = cities.filter(city => {
    const title = norm(city.title);
    const aliases = Array.isArray(city.aliases) ? city.aliases.map(norm) : [];
    return title.includes(q) || aliases.some(a => a.includes(q));
  });

  return matches.slice(0, 8).map(city => ({
    title: city.title,
    subtitle: 'Локальный словарь',
    kind: 'local'
  }));
}

export function localGeocode(cityName) {
  const q = norm(cityName);
  const cities = readCities();

  const found = cities.find(city => {
    const title = norm(city.title);
    const aliases = Array.isArray(city.aliases) ? city.aliases.map(norm) : [];
    return title === q || aliases.includes(q);
  });

  if (!found) return null;

  return {
    title: found.title,
    lat: found.lat,
    lon: found.lon
  };
}

export function hasLocalCity(cityName) {
  return !!localGeocode(cityName);
}

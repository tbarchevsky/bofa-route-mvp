import fs from 'fs';
import path from 'path';

const CACHE_FILE = path.resolve(process.cwd(), 'server/data/provider-cache.json');

function ensureFile() {
  if (!fs.existsSync(CACHE_FILE)) {
    fs.writeFileSync(CACHE_FILE, JSON.stringify({}, null, 2), 'utf-8');
  }
}

function readAll() {
  ensureFile();
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
  } catch {
    return {};
  }
}

function writeAll(data) {
  ensureFile();
  fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

export function getCache(key) {
  const data = readAll();
  const entry = data[key];
  if (!entry) return null;

  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    delete data[key];
    writeAll(data);
    return null;
  }

  return entry.value;
}

export function setCache(key, value, ttlMs) {
  const data = readAll();
  data[key] = {
    value,
    expiresAt: ttlMs ? Date.now() + ttlMs : null
  };
  writeAll(data);
}

export function makeCacheKey(scope, payload) {
  return `${scope}:${JSON.stringify(payload)}`;
}

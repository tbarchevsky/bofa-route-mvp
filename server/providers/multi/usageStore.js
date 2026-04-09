import fs from 'fs';
import path from 'path';

const FILE = path.resolve(process.cwd(), 'server/data/provider-usage.json');

function ensureFile() {
  if (!fs.existsSync(FILE)) {
    fs.writeFileSync(FILE, JSON.stringify({}, null, 2), 'utf-8');
  }
}

function readAll() {
  ensureFile();
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf-8'));
  } catch {
    return {};
  }
}

function writeAll(data) {
  ensureFile();
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function todayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUsage(provider, metric = 'requests') {
  const data = readAll();
  const day = todayKey();
  return Number(data?.[day]?.[provider]?.[metric] || 0);
}

export function addUsage(provider, amount = 1, metric = 'requests') {
  const data = readAll();
  const day = todayKey();

  data[day] ||= {};
  data[day][provider] ||= {};
  data[day][provider][metric] = Number(data[day][provider][metric] || 0) + amount;

  writeAll(data);
}

export function getAllUsage() {
  return readAll();
}

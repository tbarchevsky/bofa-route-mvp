import { providerConfig } from './providerConfig.js';
import { getUsage, addUsage } from './usageStore.js';

function canUseProvider(entry) {
  if (!entry.enabled) return false;
  const used = getUsage(entry.name, entry.metric);
  return used < entry.softLimit;
}

export function getProviderChain(kind) {
  return (providerConfig[kind] || []).filter(canUseProvider);
}

export function getProviderStatus(kind) {
  return (providerConfig[kind] || []).map(entry => {
    const used = getUsage(entry.name, entry.metric);
    return {
      name: entry.name,
      enabled: entry.enabled,
      used,
      softLimit: entry.softLimit,
      available: entry.enabled && used < entry.softLimit
    };
  });
}

export async function executeWithFallback(kind, handlers, options = {}) {
  const chain = getProviderChain(kind);
  const errors = [];

  for (const provider of chain) {
    const fn = handlers[provider.name];
    if (!fn) continue;

    try {
      const result = await fn();
      addUsage(provider.name, options.usageAmount || 1, provider.metric);
      return {
        provider: provider.name,
        result
      };
    } catch (err) {
      errors.push({
        provider: provider.name,
        message: err.message
      });
    }
  }

  const error = new Error(`No provider succeeded for ${kind}`);
  error.details = errors;
  error.status = getProviderStatus(kind);
  throw error;
}

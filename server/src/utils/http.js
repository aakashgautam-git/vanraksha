/**
 * Small helpers for calling free public APIs politely: a timeout on every
 * request, an identifying User-Agent, and an in-memory TTL cache so repeated
 * scans of the same place don't hammer the provider.
 */

const USER_AGENT = 'VanRaksha/1.0 (forest incident monitoring; MERN demo app)';

export class UpstreamError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
  }
}

export async function fetchWithTimeout(url, { timeoutMs = 8000, headers, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: { 'User-Agent': USER_AGENT, ...headers },
      signal: controller.signal,
    });
    if (!res.ok) throw new UpstreamError(`HTTP ${res.status}`, { status: res.status });
    return res;
  } catch (err) {
    if (err.name === 'AbortError') throw new UpstreamError(`Timed out after ${timeoutMs} ms`);
    if (err instanceof UpstreamError) throw err;
    throw new UpstreamError(err.message);
  } finally {
    clearTimeout(timer);
  }
}

export class TtlCache {
  constructor({ ttlMs, maxEntries = 500 }) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key, value) {
    if (this.map.size >= this.maxEntries) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
    return value;
  }

  clear() {
    this.map.clear();
  }
}

/** Runs `loader` once per key per TTL; concurrent callers share the same promise. */
export function cached(cache, key, loader) {
  const hit = cache.get(key);
  if (hit) return hit;
  const promise = loader().catch((err) => {
    cache.map.delete(key); // never cache failures
    throw err;
  });
  cache.set(key, promise);
  return promise;
}

/** Great-circle distance in metres. */
export function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6_371_000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Rounds coordinates for cache keys (~110 m), so nearby scans share results. */
export const coordKey = (lat, lng, digits = 3) => `${lat.toFixed(digits)},${lng.toFixed(digits)}`;

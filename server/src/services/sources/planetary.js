import { fetchWithTimeout, UpstreamError } from '../../utils/http.js';

/**
 * Microsoft Planetary Computer: free STAC search plus an on-the-fly raster API
 * (no key). Both Sentinel-2 L2A (optical, 10 m) and Sentinel-1 RTC (radar) come
 * from here. Crops are requested as NumPy arrays (.npy) so the server gets raw
 * values without needing an image decoder.
 */
export const STAC_SEARCH_URL = 'https://planetarycomputer.microsoft.com/api/stac/v1/search';
export const DATA_API = 'https://planetarycomputer.microsoft.com/api/data/v1';

export const DAY_MS = 24 * 3600 * 1000;
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);

/** Square bbox of `sizeKm` around the point, as [west, south, east, north]. */
export function bboxAround(lat, lng, sizeKm) {
  const half = (sizeKm * 1000) / 2;
  const dLat = half / 111_320;
  const dLng = half / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

export const bboxString = (bbox) => bbox.map((v) => v.toFixed(6)).join(',');

export async function stacSearch(body, { timeoutMs = 15_000 } = {}) {
  const res = await fetchWithTimeout(STAC_SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs,
  });
  const json = await res.json();
  if (!Array.isArray(json?.features)) throw new UpstreamError('Unexpected STAC search response');
  return json.features;
}

/** URL of a crop of one scene: `size` pixels square over `bbox`, in the given format. */
export function cropUrl({ collection, item, bbox, size, format, params }) {
  const query = new URLSearchParams({ collection, item });
  for (const [key, value] of params) query.append(key, value);
  return `${DATA_API}/item/bbox/${bboxString(bbox)}/${size}x${size}.${format}?${query}`;
}

export async function fetchNpy(url, { timeoutMs = 20_000 } = {}) {
  const res = await fetchWithTimeout(url, { timeoutMs });
  return parseNpy(Buffer.from(await res.arrayBuffer()));
}

const DTYPES = {
  '<f4': [4, (buf, o) => buf.readFloatLE(o)],
  '<f8': [8, (buf, o) => buf.readDoubleLE(o)],
  '<u2': [2, (buf, o) => buf.readUInt16LE(o)],
  '<i2': [2, (buf, o) => buf.readInt16LE(o)],
  '|u1': [1, (buf, o) => buf.readUInt8(o)],
  '<u4': [4, (buf, o) => buf.readUInt32LE(o)],
};

/**
 * Parses a NumPy .npy payload (C order) into { shape, data: Float32Array }.
 * Planetary Computer returns (bands, height, width), with a mask as the last band.
 */
export function parseNpy(buf) {
  if (buf.length < 10 || buf.readUInt8(0) !== 0x93 || buf.toString('latin1', 1, 6) !== 'NUMPY') {
    throw new UpstreamError('Not a NumPy array (the imagery service may be busy)');
  }
  const major = buf.readUInt8(6);
  const headerLen = major >= 2 ? buf.readUInt32LE(8) : buf.readUInt16LE(8);
  const start = major >= 2 ? 12 : 10;
  const header = buf.toString('latin1', start, start + headerLen);

  const descr = header.match(/'descr':\s*'([^']+)'/)?.[1];
  if (!DTYPES[descr]) throw new UpstreamError(`Unsupported array type ${descr}`);
  if (/'fortran_order':\s*True/.test(header)) throw new UpstreamError('Fortran-ordered arrays are not supported');
  const shape = (header.match(/'shape':\s*\(([^)]*)\)/)?.[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);

  const [bytes, read] = DTYPES[descr];
  const count = shape.reduce((a, b) => a * b, 1);
  const body = start + headerLen;
  if (buf.length < body + count * bytes) throw new UpstreamError('Truncated array');
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) data[i] = read(buf, body + i * bytes);
  return { shape, data };
}

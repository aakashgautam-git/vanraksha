/**
 * Canopy-loss signal from Sentinel-1 radar (C-band, terrain-corrected).
 *
 * Tree crowns scatter the radar wave many times, giving a strong cross-polarised
 * (VH) return of about −11 to −15 dB. Felled or bare ground reflects it away and
 * VH falls to −18 to −25 dB. A drop of several dB at a pixel that looked like
 * canopy is the standard radar loss signal (the idea behind RADD alerts).
 * Radar sees through cloud, so this works in the monsoon when optical can't.
 */

export const RADAR_THRESHOLDS = {
  canopyVhDb: -17, // reference VH at or above this looks like canopy
  dropDb: 3, // VH fall that counts as canopy loss
  minNeighbours: 3, // radar speckle is single-pixel; real clearings are patches
};

/** Largest tile-wide darkening discounted as weather before testing for loss. */
export const MAX_TILE_SHIFT_DB = 1;

/** Radar loss smaller than this is treated as speckle, not a finding. */
export const RADAR_MIN_HA = 1;

const toDb = (v) => 10 * Math.log10(v);
const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** 3×3 mean in linear power over valid pixels, which damps speckle before comparing dates. */
export function boxcar(values, valid, width, height) {
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = yy * width + xx;
          if (valid[j]) {
            sum += values[j];
            count++;
          }
        }
      }
      out[y * width + x] = count ? sum / count : 0;
    }
  }
  return out;
}

/**
 * Compares the newest pass with the mean of earlier same-orbit passes.
 * Each image is { width, height, vh: Float32Array (linear), valid: Uint8Array }.
 */
export function analyzeRadarChange(latest, references, { tileKm, t = RADAR_THRESHOLDS } = {}) {
  const { width, height } = latest;
  if (!references.length) throw new Error('Need at least one reference pass');
  if (references.some((r) => r.width !== width || r.height !== height)) throw new Error('Radar images differ in size');
  const n = width * height;
  const pixelHa = ((tileKm * 1000) / width) ** 2 / 10_000;

  const valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) valid[i] = latest.valid[i] && references.every((r) => r.valid[i]) ? 1 : 0;

  const now = boxcar(latest.vh, valid, width, height);
  const ref = new Float32Array(n);
  for (const r of references) {
    const smooth = boxcar(r.vh, valid, width, height);
    for (let i = 0; i < n; i++) ref[i] += smooth[i] / references.length;
  }

  const drop = new Float32Array(n).fill(Number.NaN); // reference − latest, in dB, canopy pixels only
  let validCount = 0;
  let sumRef = 0;
  let sumNow = 0;
  const canopyDrops = [];
  for (let i = 0; i < n; i++) {
    if (!valid[i] || ref[i] <= 0 || now[i] <= 0) continue;
    validCount++;
    const refDb = toDb(ref[i]);
    const nowDb = toDb(now[i]);
    sumRef += refDb;
    sumNow += nowDb;
    if (refDb >= t.canopyVhDb) {
      drop[i] = refDb - nowDb;
      canopyDrops.push(drop[i]);
    }
  }
  // Wet or dry weather darkens the whole tile a little (median 0.4–0.8 dB over intact
  // forest in testing). Discount that, capped at 1 dB so broad real loss stays visible.
  const tileShiftDb = Math.min(MAX_TILE_SHIFT_DB, Math.max(0, median(canopyDrops)));
  const raw = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (drop[i] - tileShiftDb >= t.dropDb) raw[i] = 1;
  const canopy = canopyDrops.length;

  // Keep only changed pixels inside patches.
  const labels = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!raw[i]) continue;
      let neighbours = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < width && yy < height && raw[yy * width + xx]) neighbours++;
        }
      }
      if (neighbours >= t.minNeighbours) labels[i] = 1;
    }
  }
  const lossPixels = labels.reduce((sum, v) => sum + v, 0);
  const lossHa = lossPixels * pixelHa;

  return {
    validShare: round(validCount / n),
    canopyShare: validCount ? round(canopy / validCount) : 0,
    meanVhDbReference: validCount ? round(sumRef / validCount, 1) : null,
    meanVhDbLatest: validCount ? round(sumNow / validCount, 1) : null,
    tileShiftDb: round(tileShiftDb, 1),
    pixelHa: round(pixelHa, 4),
    lossHa: round(lossHa),
    // Tiny totals are speckle; report them but don't call them a finding.
    significant: lossHa >= RADAR_MIN_HA,
    width,
    height,
    labels,
  };
}

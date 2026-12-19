/**
 * Land-change classification between two Sentinel-2 images of the same tile.
 *
 * Transparent threshold rules on standard spectral indices, not a trained model,
 * so every changed pixel can be explained:
 *   NDVI  = (NIR − Red) / (NIR + Red)        green vegetation
 *   NBR   = (NIR − SWIR2) / (NIR + SWIR2)    burn severity (dNBR, USGS scale)
 *   MNDWI = (Green − SWIR1) / (Green + SWIR1) open water
 *   NDBI  = (SWIR1 − NIR) / (SWIR1 + NIR)    built-up surfaces
 * Thresholds follow common remote-sensing practice and the original VanRakshak rules.
 */

export const CHANGE_CLASSES = ['vegetation_loss', 'bare_soil', 'built_up', 'burned', 'water', 'regrowth'];
/** Classes that mean forest was lost (regrowth and new water are reported, not scored as loss). */
export const LOSS_CLASSES = ['vegetation_loss', 'bare_soil', 'built_up', 'burned'];

export const THRESHOLDS = {
  vegetatedNdvi: 0.45, // forest/vegetation before the change
  ndviDrop: 0.2, // minimum NDVI fall to count as loss
  nonVegetatedNdvi: 0.25, // below this almost nothing green is left
  water: 0.1, // MNDWI above this is open water
  burnDnbr: 0.27, // moderate-or-worse burn
  burnedNbr: 0.1, // char-like NBR after a fire
  darkSurface: 0.07, // mean visible reflectance of char
  brightSurface: 0.12,
  flatSpectrum: 0.75, // blue/red ratio of concrete or metal (soil is redder)
  sparseNdvi: 0.3,
  regrowthGain: 0.2,
};

/**
 * If forest that was NOT classed as lost still shifted by more than this (median NDVI),
 * the whole scene changed (season, haze, smoke), so pixel-level loss can't be trusted.
 */
export const SCENE_SHIFT_LIMIT = 0.1;
/** Loss over almost all of a forested tile is also more likely a bad image pair than clearing. */
const WHOLESALE_LOSS_SHARE = 0.9;

const nd = (a, b) => (a + b === 0 ? 0 : (a - b) / (a + b));

export function indices(p) {
  return {
    ndvi: nd(p.b08, p.b04),
    nbr: nd(p.b08, p.b12),
    mndwi: nd(p.b03, p.b11),
    ndbi: nd(p.b11, p.b08),
    brightness: (p.b02 + p.b03 + p.b04) / 3,
  };
}

/** One pixel's change class between two dates, or null when nothing meaningful changed. */
export function classifyPixel(before, after, t = THRESHOLDS) {
  const b = indices(before);
  const a = indices(after);

  if (a.mndwi > t.water && b.mndwi <= t.water) return 'water';

  if (b.ndvi >= t.vegetatedNdvi) {
    const lost = b.ndvi - a.ndvi >= t.ndviDrop && a.ndvi < t.vegetatedNdvi;
    if (!lost) return null;
    // Char keeps some NDVI, so test for a burn before partial loss.
    if (b.nbr - a.nbr > t.burnDnbr && a.nbr < t.burnedNbr && a.brightness < t.darkSurface) return 'burned';
    if (a.ndvi >= t.nonVegetatedNdvi) return 'vegetation_loss';
    const flat = after.b04 > 0 && after.b02 / after.b04 > t.flatSpectrum;
    if (flat && a.brightness > t.brightSurface && a.ndbi > 0) return 'built_up';
    return 'bare_soil';
  }

  if (b.ndvi < t.sparseNdvi && a.ndvi - b.ndvi >= t.regrowthGain) return 'regrowth';
  return null;
}

const BANDS = ['b02', 'b03', 'b04', 'b08', 'b11', 'b12'];
const pixelAt = (stack, i) => Object.fromEntries(BANDS.map((band) => [band, stack[band][i]]));

/** Drops changed pixels with fewer than `min` changed neighbours (speckle, haze edges, mis-registration). */
export function removeSpeckle(labels, width, height, min) {
  if (!min) return labels;
  const out = new Uint8Array(labels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!labels[i]) continue;
      let neighbours = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < width && yy < height && labels[yy * width + xx]) neighbours++;
        }
      }
      if (neighbours < min) out[i] = 0;
    }
  }
  return out;
}

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * Compares two band stacks of the same tile.
 * `labels[i]` is 0 for no change, or 1 + the index in CHANGE_CLASSES.
 */
export function analyzeLandChange(before, after, { tileKm, minNeighbours = 0, t = THRESHOLDS } = {}) {
  const { width, height } = after;
  if (before.width !== width || before.height !== height) throw new Error('Images have different sizes');
  const n = width * height;
  const pixelHa = ((tileKm * 1000) / width) ** 2 / 10_000;

  let labels = new Uint8Array(n);
  let valid = 0;
  let forestBefore = 0;
  let forestAfter = 0;
  const forestShift = [];

  for (let i = 0; i < n; i++) {
    if (!before.valid[i] || !after.valid[i]) continue;
    valid++;
    const p0 = pixelAt(before, i);
    const p1 = pixelAt(after, i);
    const ndvi0 = nd(p0.b08, p0.b04);
    const ndvi1 = nd(p1.b08, p1.b04);
    const cls = classifyPixel(p0, p1, t);
    if (cls) labels[i] = CHANGE_CLASSES.indexOf(cls) + 1;
    if (ndvi0 >= t.vegetatedNdvi) {
      forestBefore++;
      // Shift of the forest that stayed: ≈0 when only some patches were cleared.
      if (!LOSS_CLASSES.includes(cls)) forestShift.push(ndvi1 - ndvi0);
    }
    if (ndvi1 >= t.vegetatedNdvi) forestAfter++;
  }
  labels = removeSpeckle(labels, width, height, minNeighbours);

  const classes = Object.fromEntries(CHANGE_CLASSES.map((c) => [c, 0]));
  for (let i = 0; i < n; i++) if (labels[i]) classes[CHANGE_CLASSES[labels[i] - 1]]++;
  const classHa = Object.fromEntries(CHANGE_CLASSES.map((c) => [c, round(classes[c] * pixelHa)]));
  const ndviShift = round(median(forestShift), 3);
  const lossPixels = LOSS_CLASSES.reduce((sum, c) => sum + classes[c], 0);
  const wholesale = forestBefore > 0.2 * valid && lossPixels > WHOLESALE_LOSS_SHARE * forestBefore;

  return {
    validShare: round(valid / n),
    forestShareBefore: valid ? round(forestBefore / valid) : 0,
    forestShareAfter: valid ? round(forestAfter / valid) : 0,
    ndviShift,
    // Whole tile browner/greener (season, haze, smoke): pixel loss can't be trusted.
    unreliable: Math.abs(ndviShift) > SCENE_SHIFT_LIMIT || wholesale,
    pixelHa: round(pixelHa, 4),
    classes: classHa,
    lossHa: round(lossPixels * pixelHa),
    width,
    height,
    labels,
  };
}

/** Largest loss class, for headlines ("mostly bare soil"). */
export function dominantLoss(classes) {
  return LOSS_CLASSES.reduce((best, c) => (classes[c] > (classes[best] ?? 0) ? c : best), null);
}

import { describe, expect, it } from 'vitest';
import {
  analyzeLandChange,
  classifyPixel,
  dominantLoss,
  removeSpeckle,
} from '../../src/services/analysis/landChange.js';
import { analyzeRadarChange, boxcar } from '../../src/services/analysis/radarChange.js';
import { bboxAround, parseNpy } from '../../src/services/sources/planetary.js';

// Typical surface reflectance (0–1) for a few cover types.
const FOREST = { b02: 0.02, b03: 0.05, b04: 0.03, b08: 0.35, b11: 0.15, b12: 0.07 }; // NDVI ≈ 0.84
const THINNED = { b02: 0.04, b03: 0.07, b04: 0.08, b08: 0.25, b11: 0.2, b12: 0.12 }; // NDVI ≈ 0.52: thinner but still vegetated
const GRASS = { b02: 0.05, b03: 0.08, b04: 0.09, b08: 0.2, b11: 0.22, b12: 0.15 }; // NDVI ≈ 0.38
const SOIL = { b02: 0.1, b03: 0.14, b04: 0.2, b08: 0.25, b11: 0.32, b12: 0.28 }; // NDVI ≈ 0.11, reddish
const CONCRETE = { b02: 0.2, b03: 0.21, b04: 0.22, b08: 0.24, b11: 0.28, b12: 0.25 }; // flat, bright
const CHAR = { b02: 0.03, b03: 0.04, b04: 0.05, b08: 0.09, b11: 0.14, b12: 0.13 }; // dark, low NBR
const HAZY_FOREST = { b02: 0.05, b03: 0.07, b04: 0.08, b08: 0.32, b11: 0.17, b12: 0.09 }; // NDVI 0.6
const WATER = { b02: 0.06, b03: 0.08, b04: 0.05, b08: 0.03, b11: 0.01, b12: 0.01 };

describe('classifyPixel (Sentinel-2 spectral rules)', () => {
  it.each([
    ['forest → grass', FOREST, GRASS, 'vegetation_loss'],
    ['forest → bare soil', FOREST, SOIL, 'bare_soil'],
    ['forest → concrete', FOREST, CONCRETE, 'built_up'],
    ['forest → char', FOREST, CHAR, 'burned'],
    ['land → water', SOIL, WATER, 'water'],
    ['soil → forest', SOIL, FOREST, 'regrowth'],
  ])('%s is %s', (_label, before, after, expected) => {
    expect(classifyPixel(before, after)).toBe(expected);
  });

  it('ignores unchanged forest and a small NDVI dip that stays vegetated', () => {
    expect(classifyPixel(FOREST, FOREST)).toBeNull();
    expect(classifyPixel(FOREST, THINNED)).toBeNull(); // NDVI still ≥ 0.45
  });
});

/** A synthetic band stack; `pick(x, y)` returns a cover type, or null for cloud. */
function stack(size, pick) {
  const n = size * size;
  const s = { width: size, height: size, valid: new Uint8Array(n) };
  for (const band of ['b02', 'b03', 'b04', 'b08', 'b11', 'b12']) s[band] = new Float32Array(n);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const p = pick(x, y);
      s.valid[i] = p ? 1 : 0;
      for (const band of ['b02', 'b03', 'b04', 'b08', 'b11', 'b12']) s[band][i] = p ? p[band] : 0;
    }
  }
  return s;
}

describe('analyzeLandChange', () => {
  // 20 × 20 pixels over 1 km → 50 m pixels = 0.25 ha each.
  const opts = { tileKm: 1 };
  const before = stack(20, () => FOREST);

  it('measures a cleared patch in hectares and maps it', () => {
    const after = stack(20, (x, y) => (x < 4 && y < 4 ? SOIL : FOREST)); // 16 pixels
    const r = analyzeLandChange(before, after, opts);
    expect(r.classes.bare_soil).toBe(4); // 16 × 0.25 ha
    expect(r.lossHa).toBe(4);
    expect(r.forestShareBefore).toBe(1);
    expect(r.forestShareAfter).toBe(0.96);
    expect(r.unreliable).toBe(false);
    expect(r.labels[0]).toBe(2); // bare_soil is CHANGE_CLASSES[1]
    expect(r.labels[20 * 20 - 1]).toBe(0);
    expect(dominantLoss(r.classes)).toBe('bare_soil');
  });

  it('skips pixels hidden by cloud in either image', () => {
    const after = stack(20, (x) => (x < 10 ? null : SOIL));
    const r = analyzeLandChange(before, after, opts);
    expect(r.validShare).toBe(0.5);
    expect(r.lossHa).toBe(50); // only the visible half: 200 px × 0.25 ha
  });

  it('flags haze: the forest that was not lost still shifted', () => {
    const after = stack(20, (x, y) => (x < 4 && y < 4 ? SOIL : HAZY_FOREST));
    const r = analyzeLandChange(before, after, opts);
    expect(r.ndviShift).toBeLessThan(-0.1);
    expect(r.unreliable).toBe(true);
  });

  it('flags loss over almost the whole forested tile as unreliable', () => {
    expect(analyzeLandChange(before, stack(20, () => GRASS), opts).unreliable).toBe(true);
  });

  it('trusts a large real clearing when the remaining forest is stable', () => {
    const after = stack(20, (x) => (x < 12 ? SOIL : FOREST)); // 60% cleared, like an open-cast mine
    const r = analyzeLandChange(before, after, opts);
    expect(r.ndviShift).toBe(0);
    expect(r.unreliable).toBe(false);
    expect(r.lossHa).toBe(60);
  });

  it('can drop isolated pixels as speckle', () => {
    const after = stack(20, (x, y) => (x === 10 && y === 10 ? SOIL : FOREST));
    expect(analyzeLandChange(before, after, opts).lossHa).toBe(0.25);
    expect(analyzeLandChange(before, after, { ...opts, minNeighbours: 2 }).lossHa).toBe(0);
  });

  it('removeSpeckle keeps patches', () => {
    const labels = new Uint8Array([1, 1, 0, 1, 1, 0, 0, 0, 1]); // 3 × 3: a 2 × 2 block and a lone corner
    expect([...removeSpeckle(labels, 3, 3, 2)]).toEqual([1, 1, 0, 1, 1, 0, 0, 0, 0]);
  });
});

describe('analyzeRadarChange (Sentinel-1 VH)', () => {
  const size = 20;
  const radar = (pick) => {
    const vh = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) vh[y * size + x] = 10 ** (pick(x, y) / 10);
    return { width: size, height: size, vh, valid: new Uint8Array(size * size).fill(1) };
  };
  const canopy = radar(() => -13);

  it('finds a patch where VH fell by more than 3 dB under canopy', () => {
    const latest = radar((x, y) => (x >= 5 && x < 15 && y >= 5 && y < 15 ? -20 : -13));
    const r = analyzeRadarChange(latest, [canopy, canopy], { tileKm: 1 });
    expect(r.canopyShare).toBe(1);
    expect(r.lossHa).toBeGreaterThan(10); // most of the 100-pixel (25 ha) patch survives smoothing
    expect(r.lossHa).toBeLessThanOrEqual(25);
    expect(r.significant).toBe(true);
    expect(r.meanVhDbReference).toBe(-13);
  });

  it('reports nothing when the backscatter is stable', () => {
    const r = analyzeRadarChange(radar(() => -13.5), [canopy], { tileKm: 1 });
    expect(r.lossHa).toBe(0);
    expect(r.significant).toBe(false);
  });

  it('discounts a tile-wide darkening (wet ground) before calling loss', () => {
    const latest = radar((x, y) => (x < 4 && y < 4 ? -21 : -13.8)); // all 0.8 dB darker, one patch 8 dB
    const r = analyzeRadarChange(latest, [canopy], { tileKm: 1 });
    expect(r.tileShiftDb).toBe(0.8);
    expect(r.lossHa).toBeGreaterThan(0);
    expect(r.lossHa).toBeLessThanOrEqual(4); // only the 16-pixel patch, not the whole tile
  });

  it('caps the weather discount at 1 dB, so broad loss is still found', () => {
    const r = analyzeRadarChange(radar(() => -17.5), [canopy], { tileKm: 1 }); // 4.5 dB everywhere
    expect(r.tileShiftDb).toBe(1);
    expect(r.lossHa).toBeGreaterThan(20);
  });

  it('ignores drops on ground that was never canopy', () => {
    const open = radar(() => -19);
    const r = analyzeRadarChange(radar(() => -24), [open], { tileKm: 1 });
    expect(r.canopyShare).toBe(0);
    expect(r.lossHa).toBe(0);
  });

  it('boxcar averages valid neighbours only', () => {
    const values = new Float32Array([1, 2, 3, 4]);
    const out = boxcar(values, new Uint8Array([1, 1, 1, 0]), 2, 2);
    expect(out[0]).toBeCloseTo(2); // mean of 1, 2, 3
  });
});

/** Builds a minimal .npy payload. */
function npy(descr, shape, values, write, bytes) {
  let header = `{'descr': '${descr}', 'fortran_order': False, 'shape': (${shape.join(', ')}${shape.length === 1 ? ',' : ''}), }`;
  header = header.padEnd(118, ' ') + '\n';
  const head = Buffer.alloc(10);
  head.writeUInt8(0x93, 0);
  head.write('NUMPY', 1, 'latin1');
  head.writeUInt8(1, 6);
  head.writeUInt8(0, 7);
  head.writeUInt16LE(header.length, 8);
  const body = Buffer.alloc(values.length * bytes);
  values.forEach((v, i) => body[write](v, i * bytes));
  return Buffer.concat([head, Buffer.from(header, 'latin1'), body]);
}

describe('parseNpy', () => {
  it('reads float32 and uint16 arrays with their shape', () => {
    const f = parseNpy(npy('<f4', [2, 1, 2], [0.5, 1.5, 2.5, 3.5], 'writeFloatLE', 4));
    expect(f.shape).toEqual([2, 1, 2]);
    expect([...f.data]).toEqual([0.5, 1.5, 2.5, 3.5]);
    const u = parseNpy(npy('<u2', [3], [1000, 2000, 65535], 'writeUInt16LE', 2));
    expect([...u.data]).toEqual([1000, 2000, 65535]);
  });

  it('rejects non-array and truncated payloads', () => {
    expect(() => parseNpy(Buffer.from('<html>busy</html>'))).toThrow(/Not a NumPy array/);
    const cut = npy('<f4', [4], [1, 2, 3, 4], 'writeFloatLE', 4).subarray(0, 140);
    expect(() => parseNpy(cut)).toThrow(/Truncated/);
  });
});

describe('bboxAround', () => {
  it('is centred and roughly square in metres', () => {
    const [w, s, e, n] = bboxAround(12, 76, 1.28);
    expect((w + e) / 2).toBeCloseTo(76, 6);
    expect((s + n) / 2).toBeCloseTo(12, 6);
    expect((n - s) * 111_320).toBeCloseTo(1280, 0);
  });
});

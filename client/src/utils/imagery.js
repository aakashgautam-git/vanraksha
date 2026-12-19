/**
 * Pictures of a scanned tile. Every picture covers the tile plus surrounding
 * context (ZOOM_OUT × the tile, 4:3), so the scanned square can be drawn as a
 * box in the middle of the image:
 *   - Esri World Imagery: sharp, but a mosaic of unknown date (context only)
 *   - Sentinel-2 L2A: 10 m true colour of a dated pass (Planetary Computer)
 *   - Sentinel-1 RTC: radar VH backscatter in dB, sees through cloud
 */
export const TILE_KM = 1.28;
const ZOOM_OUT = 2.4;
const ASPECT = 4 / 3;
const PC_DATA_API = 'https://planetarycomputer.microsoft.com/api/data/v1';

const metresToLat = (m) => m / 111_320;
const metresToLng = (m, lat) => m / (111_320 * Math.cos((lat * Math.PI) / 180));

/** Context bbox (west, south, east, north) and where the scanned tile sits in it, in percent. */
function contextFrame(lat, lng) {
  const halfH = (TILE_KM * 1000 * ZOOM_OUT) / 2;
  const halfW = halfH * ASPECT;
  const bbox = [
    lng - metresToLng(halfW, lat),
    lat - metresToLat(halfH),
    lng + metresToLng(halfW, lat),
    lat + metresToLat(halfH),
  ].map((n) => n.toFixed(6));
  const boxHeight = 100 / ZOOM_OUT;
  const boxWidth = 100 / (ZOOM_OUT * ASPECT);
  return {
    bbox,
    box: { left: (100 - boxWidth) / 2, top: (100 - boxHeight) / 2, width: boxWidth, height: boxHeight },
  };
}

export function tileImagery(lat, lng, { width = 800 } = {}) {
  const height = Math.round(width / ASPECT);
  const { bbox, box } = contextFrame(lat, lng);
  const url =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export' +
    `?bbox=${bbox.join(',')}&bboxSR=4326&imageSR=3857&size=${width},${height}&format=jpg&f=image`;
  return { url, box };
}

const RENDER = {
  // True colour from the red, green and blue bands, brightened for forest.
  s2: [
    ['collection', 'sentinel-2-l2a'],
    ['assets', 'B04'],
    ['assets', 'B03'],
    ['assets', 'B02'],
    ['rescale', '1000,2600'],
    ['color_formula', 'Gamma RGB 1.5 Saturation 1.15'],
    ['nodata', '0'],
  ],
  // VH backscatter: −25 dB (bare ground, black) to −5 dB (bright).
  s1: [
    ['collection', 'sentinel-1-rtc'],
    ['expression', '10*log10(vh)'],
    ['asset_as_band', 'true'],
    ['rescale', '-25,-5'],
    ['nodata', '0'],
  ],
};

/** A dated Sentinel-2 (`kind: 's2'`) or Sentinel-1 (`kind: 's1'`) crop around the tile. */
export function sentinelImagery({ kind, sceneId, lat, lng, width = 768 }) {
  const height = Math.round(width / ASPECT);
  const { bbox, box } = contextFrame(lat, lng);
  const params = new URLSearchParams([...RENDER[kind], ['item', sceneId]]);
  // Radar passes are long strips; PNG keeps the area outside the pass transparent.
  const format = kind === 's1' ? 'png' : 'jpg';
  return { url: `${PC_DATA_API}/item/bbox/${bbox.join(',')}/${width}x${height}.${format}?${params}`, box };
}

export const tileAreaHa = () => Math.round(TILE_KM * TILE_KM * 100);

/** Parses "12.50, 75.80" (also "12.5 75.8") into { lat, lng }, or null. */
export function parseCoordinates(text) {
  const match = String(text)
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export const formatLatLng = (lat, lng, digits = 4) => `${Number(lat).toFixed(digits)}, ${Number(lng).toFixed(digits)}`;

/**
 * Satellite imagery for a scanned tile, from Esri World Imagery's free export
 * endpoint (attribution: Esri, Maxar, Earthstar Geographics).
 *
 * The picture covers the tile plus surrounding context (ZOOM_OUT × the tile),
 * so the scanned square can be drawn as a box in the middle of the image.
 */
export const TILE_KM = 1.28;
const ZOOM_OUT = 2.4;
const ASPECT = 4 / 3;

const metresToLat = (m) => m / 111_320;
const metresToLng = (m, lat) => m / (111_320 * Math.cos((lat * Math.PI) / 180));

export function tileImagery(lat, lng, { width = 800 } = {}) {
  const height = Math.round(width / ASPECT);
  const halfH = (TILE_KM * 1000 * ZOOM_OUT) / 2;
  const halfW = halfH * ASPECT;
  const bbox = [
    lng - metresToLng(halfW, lat),
    lat - metresToLat(halfH),
    lng + metresToLng(halfW, lat),
    lat + metresToLat(halfH),
  ].map((n) => n.toFixed(6));

  const url =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export' +
    `?bbox=${bbox.join(',')}&bboxSR=4326&imageSR=3857&size=${width},${height}&format=jpg&f=image`;

  // Where the scanned tile sits inside the picture, in percent.
  const boxHeight = 100 / ZOOM_OUT;
  const boxWidth = 100 / (ZOOM_OUT * ASPECT);
  return {
    url,
    box: { left: (100 - boxWidth) / 2, top: (100 - boxHeight) / 2, width: boxWidth, height: boxHeight },
  };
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

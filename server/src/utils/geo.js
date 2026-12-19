/** GeoJSON stores [longitude, latitude]; these helpers keep the order straight. */

export const toPoint = (lat, lng) => ({ type: 'Point', coordinates: [lng, lat] });

export const fromPoint = (point) => ({
  lat: point.coordinates[1],
  lng: point.coordinates[0],
});

export function isValidLngLat(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return false;
  const [lng, lat] = coordinates;
  return (
    Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
  );
}

/** Escapes user text before it is used inside a RegExp (prevents ReDoS / regex injection). */
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

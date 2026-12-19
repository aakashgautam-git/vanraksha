const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '—');

const dateOnly = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** "23 Nov 2026" for an ISO date (YYYY-MM-DD), read as UTC so it never shifts a day. */
export const formatDate = (value) => (value ? dateOnly.format(new Date(value)) : '—');

export const formatShortDate = (value) => shortDate.format(new Date(value));

const UNITS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "3 hours ago", "yesterday", "just now". */
export function timeAgo(value, now = Date.now()) {
  const seconds = Math.round((new Date(value).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

export const formatCoords = (lat, lng) => `${Number(lat).toFixed(4)}°N, ${Number(lng).toFixed(4)}°E`;

/** GeoJSON [lng, lat] → { lat, lng }. */
export const pointToLatLng = (point) => ({ lat: point.coordinates[1], lng: point.coordinates[0] });

export const formatHours = (hours) => {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours} h`;
};

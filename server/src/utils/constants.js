// Domain vocabulary shared by models, validators and services.
// The React client mirrors these in client/src/utils/constants.js.

export const ROLES = Object.freeze(['citizen', 'ranger']);

export const CATEGORIES = Object.freeze([
  'illegal_logging',
  'mining',
  'fire',
  'encroachment',
  'poaching',
  'dumping',
  'other',
]);

export const CATEGORY_LABELS = Object.freeze({
  illegal_logging: 'Illegal logging',
  mining: 'Illegal mining',
  fire: 'Forest fire',
  encroachment: 'Encroachment',
  poaching: 'Poaching',
  dumping: 'Waste dumping',
  other: 'Other',
});

export const SEVERITIES = Object.freeze(['low', 'medium', 'high', 'critical']);

export const AREA_TYPES = Object.freeze([
  'national_park',
  'tiger_reserve',
  'wildlife_sanctuary',
  'reserve_forest',
  'community_forest',
  'other',
]);

export const PROTECTION_LEVELS = Object.freeze(['strict', 'moderate']);

/** Largest watch-area radius we allow; also bounds the $geoNear search. */
export const MAX_AREA_RADIUS_KM = 100;

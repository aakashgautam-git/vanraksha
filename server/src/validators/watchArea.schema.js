import { z } from 'zod';
import { AREA_TYPES, MAX_AREA_RADIUS_KM, PROTECTION_LEVELS } from '../utils/constants.js';
import { latitude, longitude, numberField, optionalText } from './common.js';

export const createWatchAreaSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(100, 'Name is too long'),
  type: z.enum(AREA_TYPES, 'Choose a valid area type'),
  protectionLevel: z.enum(PROTECTION_LEVELS, 'Choose strict or moderate protection'),
  state: optionalText(60),
  description: optionalText(500),
  lat: latitude,
  lng: longitude,
  radiusKm: numberField('Radius', 0.1, MAX_AREA_RADIUS_KM),
});

export const updateWatchAreaSchema = createWatchAreaSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update')
  .refine(
    (body) => (body.lat === undefined) === (body.lng === undefined),
    'Latitude and longitude must be changed together',
  );

export const locationQuery = z.object({ lat: latitude, lng: longitude });

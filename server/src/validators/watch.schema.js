import { z } from 'zod';
import { latitude, longitude, optionalText } from './common.js';

export const createWatchSchema = z.object({
  lat: latitude,
  lng: longitude,
  name: optionalText(80),
  autopilot: z.boolean('Autopilot must be true or false').optional(),
});

export const updateWatchSchema = z
  .object({
    name: optionalText(80),
    autopilot: z.boolean('Autopilot must be true or false').optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

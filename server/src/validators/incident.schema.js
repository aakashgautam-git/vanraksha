import { z } from 'zod';
import { CATEGORIES, SEVERITIES } from '../utils/constants.js';
import { STATUSES } from '../services/workflow.service.js';
import {
  csvEnum,
  latitude,
  longitude,
  numberField,
  objectId,
  optionalNumberField,
  optionalText,
} from './common.js';

// Arrives as multipart/form-data (so a photo can be attached): every value is a string.
export const createIncidentSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(120, 'Title is too long'),
  description: z
    .string()
    .trim()
    .min(20, 'Please describe what you saw in at least 20 characters')
    .max(2000, 'Description is too long'),
  category: z.enum(CATEGORIES, 'Choose a valid category'),
  lat: latitude,
  lng: longitude,
  locationName: optionalText(120),
  estimatedAreaHa: optionalNumberField('Estimated area', 0, 10_000),
});

export const listIncidentsQuery = z.object({
  status: csvEnum(STATUSES),
  severity: csvEnum(SEVERITIES),
  category: csvEnum(CATEGORIES),
  q: optionalText(100),
  assigned: z.enum(['me', 'none']).optional(),
  page: numberField('Page', 1, 10_000).pipe(z.int()).default(1),
  limit: numberField('Limit', 1, 100).pipe(z.int()).default(20),
  sort: z.enum(['priority', 'newest', 'oldest']).default('priority'),
});

export const changeStatusSchema = z.object({
  status: z.enum(STATUSES, 'Choose a valid status'),
  note: optionalText(1000),
  assigneeId: objectId.optional(),
});

export const addNoteSchema = z.object({
  note: z.string().trim().min(1, 'Note cannot be empty').max(1000, 'Note is too long'),
});

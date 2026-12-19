import { z } from 'zod';

/** HTML forms and multipart bodies send "" for empty inputs; treat that as "not provided". */
const blankToUndefined = (value) => (value === '' || value === null ? undefined : value);

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const idParams = z.object({ id: objectId });

/** A number that may arrive as a string (query strings, multipart forms). */
export const numberField = (label, min, max) =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number(`${label} must be a number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`),
  );

export const optionalNumberField = (label, min, max) =>
  z.preprocess(blankToUndefined, numberField(label, min, max).optional());

export const optionalText = (max) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max, `Must be at most ${max} characters`).optional());

export const latitude = numberField('Latitude', -90, 90);
export const longitude = numberField('Longitude', -180, 180);

/** Accepts `?status=a,b` or `?status=a&status=b` and returns a validated array. */
export const csvEnum = (values) =>
  z.preprocess((value) => {
    if (value === undefined || value === '') return undefined;
    const list = Array.isArray(value) ? value : String(value).split(',');
    return list.map((item) => String(item).trim()).filter(Boolean);
  }, z.array(z.enum(values)).optional());

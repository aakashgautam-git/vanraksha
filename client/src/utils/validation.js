import { CATEGORY_MAP } from './constants.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const isBlank = (value) => value === undefined || value === null || String(value).trim() === '';

/**
 * Client-side checks that mirror the API's zod schema, so users get instant
 * feedback. The server still validates everything: this is UX, not security.
 * Returns an object of field → message; empty means valid.
 */
export function validateIncidentForm(values) {
  const errors = {};
  const title = values.title?.trim() ?? '';
  const description = values.description?.trim() ?? '';

  if (title.length < 5) errors.title = 'Title must be at least 5 characters';
  else if (title.length > 120) errors.title = 'Title is too long';

  if (description.length < 20) errors.description = 'Please describe what you saw in at least 20 characters';
  else if (description.length > 2000) errors.description = 'Description is too long';

  if (!CATEGORY_MAP[values.category]) errors.category = 'Choose a category';

  const lat = Number(values.lat);
  const lng = Number(values.lng);
  if (isBlank(values.lat) || isBlank(values.lng) || Number.isNaN(lat) || Number.isNaN(lng)) {
    errors.location = 'Pick the location on the map or enter coordinates';
  } else if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    errors.location = 'Coordinates are out of range';
  }

  if (!isBlank(values.estimatedAreaHa)) {
    const area = Number(values.estimatedAreaHa);
    if (Number.isNaN(area) || area < 0 || area > 10000) {
      errors.estimatedAreaHa = 'Area must be between 0 and 10,000 hectares';
    }
  }

  if (values.photo) {
    if (!PHOTO_TYPES.includes(values.photo.type)) errors.photo = 'Photo must be a JPEG, PNG or WebP image';
    else if (values.photo.size > MAX_PHOTO_BYTES) errors.photo = 'Photo must be smaller than 5 MB';
  }

  return errors;
}

export function validateRegisterForm(values) {
  const errors = {};
  if ((values.name?.trim() ?? '').length < 2) errors.name = 'Name must be at least 2 characters';
  if (!/^\S+@\S+\.\S+$/.test(values.email?.trim() ?? '')) errors.email = 'Enter a valid email address';
  const password = values.password ?? '';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must contain a letter and a number';
  }
  if (values.confirmPassword !== password) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

/** Turns the API's `details: [{ field, message }]` into a field → message map. */
export function fieldErrorsFrom(error) {
  const map = {};
  for (const { field, message } of error?.details ?? []) {
    const key = field === 'lat' || field === 'lng' ? 'location' : field.split('.')[0];
    map[key] ??= message;
  }
  return map;
}

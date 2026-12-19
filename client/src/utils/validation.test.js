import { describe, expect, it } from 'vitest';
import { fieldErrorsFrom, validateIncidentForm, validateRegisterForm } from './validation.js';

const valid = {
  title: 'Trucks loading logs',
  description: 'Two trucks loading teak logs near the check-post at night.',
  category: 'illegal_logging',
  lat: '11.66',
  lng: '76.63',
  estimatedAreaHa: '',
};

describe('validateIncidentForm', () => {
  it('accepts a complete report', () => {
    expect(validateIncidentForm(valid)).toEqual({});
  });

  it('flags short text, a missing category and a missing location', () => {
    const errors = validateIncidentForm({ ...valid, title: 'Hi', description: 'Too short', category: '', lat: '' });
    expect(Object.keys(errors).sort()).toEqual(['category', 'description', 'location', 'title']);
  });

  it('rejects out-of-range coordinates and area', () => {
    expect(validateIncidentForm({ ...valid, lat: '95' }).location).toMatch(/out of range/);
    expect(validateIncidentForm({ ...valid, estimatedAreaHa: '-1' }).estimatedAreaHa).toBeDefined();
  });

  it('checks the photo type and size', () => {
    const pdf = { type: 'application/pdf', size: 100 };
    const huge = { type: 'image/jpeg', size: 6 * 1024 * 1024 };
    expect(validateIncidentForm({ ...valid, photo: pdf }).photo).toMatch(/JPEG/);
    expect(validateIncidentForm({ ...valid, photo: huge }).photo).toMatch(/5 MB/);
    expect(validateIncidentForm({ ...valid, photo: { type: 'image/png', size: 1000 } })).toEqual({});
  });
});

describe('validateRegisterForm', () => {
  it('requires a letter+number password and matching confirmation', () => {
    const errors = validateRegisterForm({ name: 'Asha', email: 'a@b.in', password: 'abcdefgh', confirmPassword: 'x' });
    expect(errors.password).toMatch(/letter and a number/);
    expect(errors.confirmPassword).toBe('Passwords do not match');
  });
});

describe('fieldErrorsFrom', () => {
  it('maps API details to form fields, folding lat/lng into "location"', () => {
    const map = fieldErrorsFrom({
      details: [
        { field: 'lat', message: 'Latitude must be a number' },
        { field: 'lng', message: 'Longitude must be a number' },
        { field: 'title', message: 'Too short' },
      ],
    });
    expect(map).toEqual({ location: 'Latitude must be a number', title: 'Too short' });
  });
});

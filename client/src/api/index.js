import { api } from './client.js';

/** One function per API endpoint, so components never build URLs themselves. */

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials),
  officerLogin: (pin) => api.post('/auth/officer', { pin }),
  register: (details) => api.post('/auth/register', details),
  me: () => api.get('/auth/me'),
};

export const incidentApi = {
  list: (params, config) => api.get('/incidents', { params, ...config }),
  get: (id) => api.get(`/incidents/${id}`),
  /** `formData` carries the fields plus an optional `photo` file. */
  create: (formData) => api.post('/incidents', formData),
  changeStatus: (id, body) => api.patch(`/incidents/${id}/status`, body),
  addNote: (id, note) => api.post(`/incidents/${id}/notes`, { note }),
  remove: (id) => api.delete(`/incidents/${id}`),
};

export const watchAreaApi = {
  list: () => api.get('/watch-areas'),
  check: (lat, lng, config) => api.get('/watch-areas/check', { params: { lat, lng }, ...config }),
  create: (body) => api.post('/watch-areas', body),
  update: (id, body) => api.patch(`/watch-areas/${id}`, body),
  remove: (id) => api.delete(`/watch-areas/${id}`),
};

export const statsApi = {
  overview: () => api.get('/stats/overview'),
};

export const userApi = {
  rangers: () => api.get('/users/rangers'),
};

export const watchApi = {
  list: () => api.get('/watches'),
  get: (id) => api.get(`/watches/${id}`),
  /** Adds the tile to the watchlist and runs its first scan (can take ~15 s). */
  create: (body) => api.post('/watches', body, { timeout: 90_000 }),
  rescan: (id) => api.post(`/watches/${id}/scan`, null, { timeout: 90_000 }),
  update: (id, body) => api.patch(`/watches/${id}`, body),
  remove: (id) => api.delete(`/watches/${id}`),
};

export const firesApi = {
  india: () => api.get('/fires'),
};

export const publicApi = {
  highlight: () => api.get('/public/highlight'),
  health: () => api.get('/health', { timeout: 5000 }),
};

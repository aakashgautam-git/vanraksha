import axios from 'axios';

const TOKEN_KEY = 'vanraksha.token';

export const tokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** A normalised error the UI can render: message, HTTP status and per-field details. */
export class ApiError extends Error {
  constructor(message, { status = 0, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = Array.isArray(details) ? details : [];
    this.meta = Array.isArray(details) ? undefined : details;
  }
}

export const SESSION_EXPIRED_EVENT = 'vanraksha:session-expired';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 20_000,
});

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  // Every success response is `{ data }`: unwrap it so callers get the payload.
  (response) => response.data?.data ?? null,
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error);

    if (!error.response) {
      const message =
        error.code === 'ECONNABORTED'
          ? 'The server took too long to respond. Please try again.'
          : 'Cannot reach the server. Check your connection and try again.';
      return Promise.reject(new ApiError(message, { code: 'NETWORK_ERROR' }));
    }

    const { status, data } = error.response;
    const body = data?.error ?? {};

    // A stored token that the server rejects means the session is over.
    if (status === 401 && tokenStorage.get()) {
      tokenStorage.clear();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }

    return Promise.reject(
      new ApiError(body.message || `Request failed (${status})`, {
        status,
        code: body.code,
        details: body.details,
      }),
    );
  },
);

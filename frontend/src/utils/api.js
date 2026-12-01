import axios from 'axios';

// Uses VITE_API_URL env variable in production (set on Vercel).
// Falls back to localhost for local development. Trailing slashes are stripped
// so paths never produce double slashes (e.g. //api).
export const API_ROOT = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

const api = axios.create({
  baseURL: `${API_ROOT}/api`,
  timeout: 60000, // Accommodate Render free-tier cold starts (up to ~50s)
});

api.interceptors.request.use(
  (config) => {
    const userInfo = localStorage.getItem('userInfo');
    if (userInfo) {
      try {
        const { token } = JSON.parse(userInfo);
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
      } catch {
        localStorage.removeItem('userInfo');
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const isTransientColdStartError = (error) =>
  !error.response || [502, 503, 504].includes(error.response.status);

// Retry idempotent GET requests once if Render is waking from spin-down
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (
      config &&
      config.method?.toLowerCase() === 'get' &&
      !config._retriedColdStart &&
      isTransientColdStartError(error)
    ) {
      config._retriedColdStart = true;
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return api(config);
    }
    return Promise.reject(error);
  }
);

/**
 * Formats API errors, giving a clear message during Render cold starts or network drops.
 */
export const getApiErrorMessage = (error, fallback = 'Request failed') => {
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (isTransientColdStartError(error)) {
    return 'Server is waking up or unreachable. Please wait a few seconds and try again.';
  }
  return fallback;
};

/**
 * Fires a lightweight non-blocking ping to wake a sleeping Render backend on page load.
 */
export const wakeUpBackend = () => {
  fetch(`${API_ROOT}/`, { method: 'GET', mode: 'cors' }).catch(() => {});
};

export default api;

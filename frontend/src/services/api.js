import axios from 'axios';
import { API_BASE_URL } from '../constants';

export const TOKEN_KEY = 'rentmate_token';
export const UNAUTHORIZED_EVENT = 'rentmate:unauthorized';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error);

    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthAttempt = url.startsWith('/auth/login') || url.startsWith('/auth/register');
    // An expired/invalid session anywhere in the app signs the user out cleanly.
    if (status === 401 && !isAuthAttempt && localStorage.getItem(TOKEN_KEY)) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

export const isCancelError = (err) => axios.isCancel(err);

export const getErrorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err && !err.response && err.request) {
    return 'Cannot reach the server. Check that the backend is running and try again.';
  }
  return err?.message && !err.response ? err.message : fallback;
};

export default api;

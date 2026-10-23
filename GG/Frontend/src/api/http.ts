import axios from 'axios';
import { getApiBase } from './apiBase';

export const http = axios.create({
  baseURL: getApiBase(),
  withCredentials: true,
});

/** Fired on window when the server says the session is gone (AuthContext listens). */
export const AUTH_EXPIRED_EVENT = 'auth:expired';

// 401s from these are expected answers, not an expired session.
const AUTH_PROBE_PATHS = ['/api/auth/me', '/api/login'];

const notifyIfSessionExpired = (error: unknown) => {
  const err = error as { config?: { url?: string }; response?: { status?: number } };
  const url = String(err?.config?.url || '');
  if (err?.response?.status === 401 && !AUTH_PROBE_PATHS.some((p) => url.endsWith(p))) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
  return Promise.reject(error);
};

http.interceptors.response.use((response) => response.data, notifyIfSessionExpired);
// Some api/ modules (AI Assistant, Discover, uploads) call axios directly; give them the same
// 401 handling without changing their response shape. AuthContext imports this module at startup.
axios.interceptors.response.use((response) => response, notifyIfSessionExpired);

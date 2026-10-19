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

http.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const url = String(error?.config?.url || '');
    if (error?.response?.status === 401 && !AUTH_PROBE_PATHS.some((p) => url.endsWith(p))) {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  }
);

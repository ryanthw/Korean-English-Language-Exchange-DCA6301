// Unit tests for routeErrorKind (task 080, D6KELE-83).
import { describe, expect, it } from 'vitest';
import { routeErrorKind } from './routeErrorKind';

// What React Router stores as the route error for `throw data(…, { status })` or an unmatched URL.
const routeResponse = (status: number) => ({ status, statusText: '', internal: false, data: null });

describe('routeErrorKind', () => {
  it('shows the not-found page for a 404 route response', () => {
    expect(routeErrorKind(routeResponse(404))).toBe('not-found');
    expect(routeErrorKind({ ...routeResponse(404), internal: true, statusText: 'Not Found' })).toBe('not-found');
  });

  it.each([401, 403, 500, 503])('shows the error page for a %i route response', (status) => {
    expect(routeErrorKind(routeResponse(status))).toBe('error');
  });

  it('shows the error page for thrown errors and other values', () => {
    expect(routeErrorKind(new Error('boom'))).toBe('error');
    expect(routeErrorKind(new TypeError('Failed to fetch dynamically imported module'))).toBe('error');
    expect(routeErrorKind('oops')).toBe('error');
    expect(routeErrorKind(null)).toBe('error');
    expect(routeErrorKind(undefined)).toBe('error');
    expect(routeErrorKind({ status: 404 })).toBe('error'); // not a route response
  });
});

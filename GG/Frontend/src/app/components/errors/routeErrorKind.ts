// What a route error element should show (task 080, D6KELE-83). Pure, so it can be unit-tested.
import { isRouteErrorResponse } from 'react-router';

export type RouteErrorKind = 'not-found' | 'error';

/** A 404 route response shows the not-found page; anything else is an unexpected error (plan D3). */
export function routeErrorKind(error: unknown): RouteErrorKind {
  return isRouteErrorResponse(error) && error.status === 404 ? 'not-found' : 'error';
}

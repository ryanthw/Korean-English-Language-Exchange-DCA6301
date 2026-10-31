import { useCallback, useEffect, useRef, useState } from 'react';
import { getDashboardSummary } from '@/api/dashboardApi';
import type { DashboardRange, DashboardSummary } from './types';

// Loads the dashboard summary for HomeDashboard (task 024; contract → Frontend rules).
// - `loading` is true only until the first summary (or failure) arrives; later requests (range
//   change, refetch, tab shown again) keep the current data and set `refreshing` instead (D6, D7).
// - Only the newest request's answer is used, so fast range toggles end on the last range (D6).
// - A 401 isn't an error here: the shared http client fires auth:expired and AuthContext redirects.
// - When the tab is shown again, it refetches at most once every 30 s (D5).

/** Minimum time between refetches triggered by the tab becoming visible again. */
export const VISIBILITY_REFETCH_MS = 30 * 1000;

export interface DashboardSummaryState {
  data: DashboardSummary | undefined;
  loading: boolean;
  refreshing: boolean;
  error: unknown;
  refetch: () => void;
}

const isUnauthorized = (err: unknown) =>
  (err as { response?: { status?: number } } | null)?.response?.status === 401;

/**
 * @param enabled false → no requests (the dev fixture mode, plan D3); the page uses the fixture instead.
 */
export function useDashboardSummary(range: DashboardRange, { enabled = true }: { enabled?: boolean } = {}): DashboardSummaryState {
  const [data, setData] = useState<DashboardSummary>();
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const requestId = useRef(0);
  const lastRequestAt = useRef(0);
  const rangeRef = useRef(range);
  useEffect(() => {
    rangeRef.current = range;
  }, [range]);

  const load = useCallback(async (r: DashboardRange) => {
    const id = ++requestId.current;
    lastRequestAt.current = Date.now();
    setRefreshing(true);
    try {
      const summary = await getDashboardSummary(r);
      if (id !== requestId.current) return; // a newer request is on its way
      setData(summary);
      setError(null);
      setLoading(false);
    } catch (err) {
      if (id !== requestId.current) return;
      if (isUnauthorized(err)) return; // the session handler redirects to /login; keep the skeletons until then
      console.error('Dashboard summary failed', err);
      setError(err);
      setLoading(false);
    } finally {
      if (id === requestId.current) setRefreshing(false);
    }
  }, []);

  // First load and every range change.
  useEffect(() => {
    if (enabled) void load(range);
  }, [enabled, range, load]);

  const refetch = useCallback(() => {
    if (enabled) void load(rangeRef.current);
  }, [enabled, load]);

  // Coming back to the tab (e.g. after finishing a game elsewhere) refreshes the summary (IP US2 AC5).
  useEffect(() => {
    if (!enabled) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRequestAt.current >= VISIBILITY_REFETCH_MS) {
        refetch();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [enabled, refetch]);

  return { data, loading: enabled && loading, refreshing, error, refetch };
}

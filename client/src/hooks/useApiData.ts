import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "../lib/api";

function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError(0, "UNKNOWN", errorMessage(error));
}

export interface QueryState<T> {
  data: T;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
  setData: (updater: T | ((previous: T) => T)) => void;
}

/**
 * Small data-fetching hook with loading, error and reload support.
 * The loader runs again when any dependency or reload() changes.
 */
export function useApiData<T>(loader: () => Promise<T>, deps: unknown[], initialData: T): QueryState<T> {
  const [data, setDataState] = useState<T>(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((result) => {
        if (!cancelled) {
          setDataState(result);
          setLoading(false);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(normalizeError(caught));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const setData = useCallback((updater: T | ((previous: T) => T)) => {
    setDataState((previous) => (typeof updater === "function" ? (updater as (prev: T) => T)(previous) : updater));
  }, []);

  return { data, loading, error, reload, setData };
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** Debounce a rapidly changing value (for example a search box). */
export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs an async loader on mount and whenever `deps` change, tracking
 * loading / error / data. Results of superseded calls are ignored, so a slow
 * old response can never overwrite a newer one.
 *
 *   const { data, error, loading, reload, setData } = useApi(() => incidentApi.get(id), [id]);
 */
export function useApi(loader, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const callId = useRef(0);
  // The caller lists the loader's dependencies, exactly like useEffect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps);

  const run = useCallback(async () => {
    const id = ++callId.current;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await load();
      if (id === callId.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === callId.current) setState((prev) => ({ ...prev, error, loading: false }));
    }
  }, [load]);

  useEffect(() => {
    run();
  }, [run]);

  const setData = useCallback((updater) => {
    setState((prev) => ({ ...prev, data: typeof updater === 'function' ? updater(prev.data) : updater }));
  }, []);

  return { ...state, reload: run, setData };
}

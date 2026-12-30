import { useEffect, useState } from 'react';
import { api } from '../api/client';
export function useResource(path, { auth = true } = {}) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({
    path: null,
    data: null,
    loading: true,
    error: null,
  });
  useEffect(() => {
    const controller = new AbortController();
    setState({ path, data: null, loading: true, error: null });
    api(path, { signal: controller.signal, auth })
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ path, data, loading: false, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState({ path, data: null, loading: false, error });
      });
    return () => controller.abort();
  }, [path, auth, version]);
  return {
    ...(state.path === path
      ? state
      : { data: null, loading: true, error: null }),
    reload: () => setVersion((v) => v + 1),
  };
}

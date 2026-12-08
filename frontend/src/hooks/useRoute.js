import { useCallback, useEffect, useState } from 'react';

/** Minimal History-API router. `navigate` is referentially stable. */
export function useRoute() {
  const [route, setRoute] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path) => {
    window.history.pushState({}, '', path);
    setRoute(path);
  }, []);

  return { route, navigate };
}

/** Splits '/game/abc/' into { name: 'game', param: 'abc' }. */
export function matchRoute(route) {
  const [name = '', param = ''] = route.split('/').filter(Boolean);
  return { name, param };
}

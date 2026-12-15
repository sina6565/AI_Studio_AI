import React, { Suspense, useEffect, useState } from 'react';
import { OPEN_AUTH_EVENT, OpenAuthDetail } from './authModal';

const AuthModal = React.lazy(() => import('./AuthModal'));

/**
 * Loads the sign-in modal only the first time something asks for it, so the
 * landing page pays nothing for it until a visitor clicks Login.
 */
const AuthModalGate: React.FC = () => {
  const [first, setFirst] = useState<OpenAuthDetail | null>(null);
  useEffect(() => {
    if (first) return undefined;
    const onOpen = (event: Event) => setFirst((event as CustomEvent<OpenAuthDetail>).detail || {});
    window.addEventListener(OPEN_AUTH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AUTH_EVENT, onOpen);
  }, [first]);
  if (!first) return null;
  return <Suspense fallback={null}><AuthModal pending={first} /></Suspense>;
};

export default AuthModalGate;

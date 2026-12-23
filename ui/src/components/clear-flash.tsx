'use client';

import { useEffect } from 'react';

// A message is shown once: take it out of the address, so a reload or a shared link doesn't repeat it.
export function ClearFlash() {
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('ok');
    url.searchParams.delete('error');
    window.history.replaceState(window.history.state, '', url);
  }, []);
  return null;
}

import { useEffect, useState } from 'react';

/** Unfolded there is room for two things side by side. */
export function useWide(): boolean {
  const q = '(min-width: 700px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

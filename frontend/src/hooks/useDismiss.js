import { useEffect } from 'react';

// Calls onDismiss on Escape and, when a ref is given, on clicks outside it.
export default function useDismiss(active, onDismiss, ref) {
  useEffect(() => {
    if (!active) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onDismiss();
    };
    const handlePointer = (e) => {
      if (ref?.current && !ref.current.contains(e.target)) onDismiss();
    };
    document.addEventListener('keydown', handleKey);
    if (ref) document.addEventListener('mousedown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey);
      if (ref) document.removeEventListener('mousedown', handlePointer);
    };
  }, [active, onDismiss, ref]);
}

/**
 * useDebounce — delay updating a value until `delayMs` have passed without
 * a new change. Keeps the UI responsive (immediate local state) while
 * preventing expensive downstream effects (server queries, URL pushes)
 * from firing on every keystroke.
 *
 *   const [raw, setRaw] = useState("");
 *   const debounced = useDebounce(raw, 300);
 *   // use debounced in query keys, URL writes, etc.
 */
import * as React from "react";

export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = React.useState(value);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);

  return debounced;
}

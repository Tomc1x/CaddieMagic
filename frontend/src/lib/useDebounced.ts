import { useEffect, useState } from "react";

/** Valeur qui ne change qu'après `ms` sans nouvelle frappe : évite une requête par lettre. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

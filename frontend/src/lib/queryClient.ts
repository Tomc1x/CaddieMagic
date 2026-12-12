import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/** Une seule nouvelle tentative, et seulement pour une panne réseau ou une erreur serveur (jamais pour une erreur 4xx). */
export function createQueryClient() {
  const isTest = import.meta.env.MODE === "test";
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Hors ligne, on tente quand même : le service worker répond avec les dernières données connues.
        networkMode: "offlineFirst",
        retry: (count, error) => !isTest && count < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
}

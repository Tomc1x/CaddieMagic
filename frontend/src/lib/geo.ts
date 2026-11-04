export type Position = { latitude: number; longitude: number };
export type GeoFailure = "denied" | "unsupported" | "unavailable";

/** Position de l'appareil. Rejette avec « denied » (refus), « unsupported » (pas de géolocalisation) ou « unavailable ». */
export function getPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject("unsupported" satisfies GeoFailure);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: round(p.coords.latitude), longitude: round(p.coords.longitude) }),
      (e) => reject((e.code === 1 ? "denied" : "unavailable") satisfies GeoFailure),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

// 6 décimales ≈ 11 cm : suffisant, et conforme à la précision stockée côté serveur
const round = (n: number) => Math.round(n * 1e6) / 1e6;

import { api } from "@/lib/api";

export type PushState = "unsupported" | "unavailable" | "denied" | "off" | "on";

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Clé VAPID (base64url) → octets, comme l'attend `pushManager.subscribe`. */
function keyBytes(base64url: string): ArrayBuffer {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

/** Où en est cet appareil : notifications impossibles, refusées, désactivées ou actives. */
export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  const { public_key } = await api<{ public_key: string | null }>("GET", "/push/key");
  if (!public_key) return "unavailable";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? "on" : "off";
}

export async function enablePush(): Promise<PushState> {
  const { public_key } = await api<{ public_key: string | null }>("GET", "/push/key");
  if (!public_key) return "unavailable";
  if ((await Notification.requestPermission()) !== "granted") return "denied";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api("POST", "/push/subscriptions", { endpoint: json.endpoint, keys: json.keys });
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api("DELETE", "/push/subscriptions", undefined, { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
  return "off";
}

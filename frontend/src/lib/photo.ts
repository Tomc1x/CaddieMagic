import { api } from "@/lib/api";

const MAX_SIDE = 1280;
const QUALITY = 0.85;

/**
 * Réduit une photo avant l'envoi (une photo de téléphone pèse souvent 4 à 10 Mo) : 1280 px au plus, en JPEG.
 * Si le navigateur ne sait pas la décoder, on envoie l'original : le serveur vérifie de toute façon le type.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/** Envoie la photo (réduite) à une route `…/photo` et renvoie la réponse du serveur. */
export async function uploadPhoto<T>(path: string, file: Blob): Promise<T> {
  const body = new FormData();
  body.append("image", await shrinkPhoto(file), "photo.jpg");
  return api<T>("POST", path, body);
}

export const removePhoto = <T,>(path: string) => api<T>("DELETE", path);

import { maxPhotoBytes } from "../shared/catalog.ts";
import type { Studio } from "../shared/catalog.ts";

export type PublicStudio = Studio & { bookingEnabled: boolean; previewOnly?: boolean };
export type FieldError = { path: string; message: string };

export class ApiError extends Error {
  constructor(public status: number, public payload: { message?: string; fields?: FieldError[]; studio?: PublicStudio }) {
    super(payload.message || "Сервер временно недоступен. Попробуйте ещё раз.");
  }
}

export async function api<T>(url: string, method = "GET", data?: unknown, signal?: AbortSignal): Promise<T> {
  const requestSignal = AbortSignal.timeout(method === "GET" ? 12000 : 45000);
  const response = await fetch(url, {
    method,
    headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: signal ? AbortSignal.any([signal, requestSignal]) : requestSignal,
  }).catch(() => { throw new Error("Не удалось связаться с сервером. Проверьте подключение и повторите попытку."); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new ApiError(response.status, result ?? {});
  return result as T;
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : "Не удалось выполнить действие.";

export function photoData(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > maxPhotoBytes || !file.size) {
    return Promise.reject(new Error("Выберите непустое изображение JPEG, PNG или WebP до 5 МБ."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader.readAsDataURL(file);
  });
}

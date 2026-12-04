import type { WirePayload } from "./model";

export type Correction = {
  payload: WirePayload | null;
  request?: string;
  replacement?: string;
};

export function correctionKey(user: string, shop: string, original: string) {
  return `kural:correction:v1:${user}:${shop}:${original}`;
}

export function readCorrection(key: string): Correction | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!value || typeof value !== "object") return null;
    if (value.replacement && typeof value.replacement === "string")
      return { payload: null, replacement: value.replacement };
    if (!value.payload || typeof value.payload !== "object") return null;
    return {
      payload: value.payload,
      request: typeof value.request === "string" ? value.request : undefined,
    };
  } catch {
    return null;
  }
}

export function writeCorrection(key: string, correction: Correction) {
  sessionStorage.setItem(key, JSON.stringify(correction));
}

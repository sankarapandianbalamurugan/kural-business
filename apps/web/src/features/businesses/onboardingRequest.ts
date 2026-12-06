// Store only the request identity and a digest. The shop form remains in memory.
export async function onboardingRequest(key: string, payload: string) {
  try {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(payload),
    );
    const digest = Array.from(new Uint8Array(bytes), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      saved?.digest === digest &&
      typeof saved.id === "string" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(saved.id)
    ) {
      return saved.id as string;
    }
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, JSON.stringify({ digest, id }));
    return id;
  } catch {
    // The mounted form still keeps its retry ID if browser storage is unavailable.
    return null;
  }
}

export function forgetOnboardingRequest(key: string, id: string) {
  try {
    if (JSON.parse(sessionStorage.getItem(key) ?? "null")?.id === id)
      sessionStorage.removeItem(key);
  } catch {
    // A successful creation remains valid even when browser storage fails.
  }
}

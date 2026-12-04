import { parseVoiceDraft } from "../_shared/voice-contract.ts";
import { ProviderError } from "./providers.ts";

type Prior = ReturnType<typeof parseVoiceDraft>;
type Dependencies = {
  authenticate(token: string, signal: AbortSignal): Promise<string | null>;
  reserve(
    shop: string,
    actor: string,
    request: string,
    signal: AbortSignal,
  ): Promise<string>;
  provider?: {
    transcribe(
      audio: Blob,
      filename: string,
      signal: AbortSignal,
    ): Promise<string>;
    extract(
      transcript: string,
      today: string,
      signal: AbortSignal,
      prior?: Prior,
    ): Promise<unknown>;
  };
  origin: string;
  maximumBytes: number;
};
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const mimeExtensions: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "mp4",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
};

export async function boundedAudio(audio: Blob, max: number) {
  const type = audio.type.split(";")[0];
  const extension = mimeExtensions[type];
  if (!extension || audio.size < 16 || audio.size > max) return null;
  const bytes = new Uint8Array(await audio.slice(0, 16).arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  const recognized =
    extension === "webm"
      ? [0x1a, 0x45, 0xdf, 0xa3].every((value, i) => bytes[i] === value)
      : extension === "ogg"
        ? text.startsWith("OggS")
        : extension === "mp4"
          ? text.slice(4, 8) === "ftyp"
          : text.startsWith("RIFF") && text.slice(8, 12) === "WAVE";
  return recognized ? `recording.${extension}` : null;
}

export function voiceHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    const headers = {
      "Access-Control-Allow-Origin": deps.origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "authorization, apikey, content-type, x-client-info",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const json = (status: number, value: unknown) =>
      Response.json(value, { status, headers });
    if (req.headers.get("origin") && req.headers.get("origin") !== deps.origin)
      return json(403, { error: "origin" });
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json(405, { error: "method" });
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return json(401, { error: "login" });
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(25000)]);
    try {
      const actor = await deps.authenticate(token, signal);
      if (!actor) return json(401, { error: "login" });
      if (!deps.provider)
        return json(503, { error: "provider_not_configured" });
      const max = deps.maximumBytes + 16384;
      if (Number(req.headers.get("content-length")) > max || !req.body)
        return json(413, { error: "size" });
      const reader = req.body.getReader();
      const cancel = () => {
        void reader.cancel().catch(() => {});
      };
      signal.addEventListener("abort", cancel, { once: true });
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.length;
        if (size > max) {
          await reader.cancel();
          return json(413, { error: "size" });
        }
        chunks.push(next.value);
      }
      signal.removeEventListener("abort", cancel);
      signal.throwIfAborted();
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.length;
      }
      let form: FormData;
      try {
        form = await new Response(body, {
          headers: { "Content-Type": req.headers.get("content-type") ?? "" },
        }).formData();
      } catch {
        return json(422, { error: "form" });
      }
      const shop = form.get("shop"),
        request = form.get("request"),
        audio = form.get("audio"),
        typed = form.get("transcript");
      if (
        typeof shop !== "string" ||
        !uuid.test(shop) ||
        typeof request !== "string" ||
        !uuid.test(request)
      )
        return json(422, { error: "fields" });
      const filename =
        audio instanceof Blob
          ? await boundedAudio(audio, deps.maximumBytes)
          : null;
      if (
        audio
          ? !filename || typed !== null
          : typeof typed !== "string" || !typed.trim() || typed.length > 4000
      )
        return json(422, { error: "input" });
      const context = form.get("draft");
      let prior: Prior = null;
      if (context !== null) {
        if (typeof context !== "string" || context.length > 12000)
          return json(422, { error: "context" });
        try {
          prior = parseVoiceDraft(JSON.parse(context));
        } catch {
          return json(422, { error: "context" });
        }
        if (!prior) return json(422, { error: "context" });
      }
      const today = await deps.reserve(shop, actor, request, signal);
      const transcript =
        audio instanceof Blob && filename
          ? await deps.provider.transcribe(audio, filename, signal)
          : String(typed).trim();
      if (!transcript || transcript.length > 4000)
        return json(422, { error: "transcript" });
      const draft = parseVoiceDraft(
        await deps.provider.extract(transcript, today, signal, prior),
      );
      if (!draft) return json(422, { error: "extraction" });
      return json(200, { draft, today });
    } catch (error) {
      const status = signal.aborted
        ? 504
        : error instanceof ProviderError
          ? error.status
          : 502;
      return json(status, { error: "processing" });
    }
  };
}

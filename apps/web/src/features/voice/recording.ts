import { useEffect, useRef, useState } from "react";

function limit(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : fallback;
}
const maxSeconds = limit(import.meta.env.VITE_VOICE_MAX_SECONDS, 30, 5, 60);
const maxBytes = limit(
  import.meta.env.VITE_VOICE_MAX_BYTES,
  4_194_304,
  1024,
  8_388_608,
);
const formats = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/wav",
];
export function useRecording() {
  const [audio, setAudio] = useState<Blob | null>(null);
  const [state, setState] = useState<"idle" | "requesting" | "recording">(
    "idle",
  );
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<
    "micDenied" | "micError" | "micSize" | null
  >(null);
  const ref = useRef<{
    generation: number;
    stream?: MediaStream;
    recorder?: MediaRecorder;
    timer?: number;
  }>({ generation: 0 });
  useEffect(() => {
    const current = ref.current;
    return () => {
      current.generation++;
      window.clearInterval(current.timer);
      current.stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  function finish(discard = false) {
    const current = ref.current;
    if (discard) current.generation++;
    window.clearInterval(current.timer);
    if (current.recorder?.state === "recording") current.recorder.stop();
    current.stream?.getTracks().forEach((track) => track.stop());
    current.recorder = undefined;
    current.stream = undefined;
    setState("idle");
    if (discard) setAudio(null);
  }
  function stop() {
    const current = ref.current;
    window.clearInterval(current.timer);
    if (current.recorder?.state === "recording") current.recorder.stop();
  }
  async function start() {
    const current = ref.current;
    const generation = ++current.generation;
    setState("requesting");
    setError(null);
    setAudio(null);
    setSeconds(0);
    try {
      const supported =
        typeof MediaRecorder !== "undefined" &&
        formats.find((type) => MediaRecorder.isTypeSupported(type));
      if (!supported || !navigator.mediaDevices?.getUserMedia)
        throw new Error("Microphone unavailable");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.generation !== generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = stream;
      const recorder = new MediaRecorder(stream, { mimeType: supported });
      current.recorder = recorder;
      const parts: Blob[] = [];
      let size = 0;
      recorder.ondataavailable = (event) => {
        if (current.generation !== generation) return;
        size += event.data.size;
        if (size > maxBytes) {
          finish(true);
          setError("micSize");
          return;
        }
        if (event.data.size) parts.push(event.data);
      };
      recorder.onerror = () => {
        if (current.generation === generation) {
          finish(true);
          setError("micError");
        }
      };
      recorder.onstop = () => {
        if (current.generation !== generation) return;
        if (size) setAudio(new Blob(parts, { type: recorder.mimeType }));
        else setError("micError");
        finish();
      };
      recorder.start(250);
      setState("recording");
      const started = performance.now();
      current.timer = window.setInterval(() => {
        const elapsed = Math.floor((performance.now() - started) / 1000);
        setSeconds(Math.min(elapsed, maxSeconds));
        if (elapsed >= maxSeconds) stop();
      }, 250);
    } catch (error) {
      if (current.generation === generation) {
        finish(true);
        setError(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "micDenied"
            : "micError",
        );
      }
    }
  }
  return {
    audio,
    state,
    seconds,
    error,
    start,
    stop,
    cancel: () => finish(true),
  };
}

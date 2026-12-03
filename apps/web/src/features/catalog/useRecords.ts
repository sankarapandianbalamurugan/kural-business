import { useEffect, useRef, useState } from "react";

export function useRecords<T>(load: (signal: AbortSignal) => Promise<T[]>) {
  const [rows, setRows] = useState<T[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [loaded, setLoaded] = useState<typeof load | null>(null);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"saveError" | "duplicate" | null>(null);
  const busy = useRef(false);
  const reload = () => {
    setStatus("loading");
    setRevision((value) => value + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (records) => {
        if (controller.signal.aborted) return;
        setLoaded(() => load);
        setRows(records);
        setStatus("ready");
      },
      () => {
        if (controller.signal.aborted) return;
        setLoaded(() => load);
        setRows([]);
        setStatus("error");
      },
    );
    return () => controller.abort();
  }, [load, revision]);

  async function save(action: () => Promise<void>, done: () => void) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await action();
      done();
      reload();
    } catch (failure) {
      setError(
        typeof failure === "object" &&
          failure &&
          "code" in failure &&
          failure.code === "23505"
          ? "duplicate"
          : "saveError",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return {
    rows: loaded === load ? rows : [],
    status: loaded === load ? status : ("loading" as const),
    pending,
    error,
    save,
    reload,
    clearError: () => setError(null),
  };
}

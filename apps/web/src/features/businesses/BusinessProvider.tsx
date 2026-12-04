import { useEffect, useState, type ReactNode } from "react";
import type { Business, BusinessService } from "../../lib/services";
import { BusinessContext } from "./context";

export function BusinessProvider({
  userId,
  service,
  children,
}: {
  userId: string;
  service: BusinessService;
  children: ReactNode;
}) {
  const storageKey = `kural-production:business:${userId}`;
  const [businesses, setBusinesses] = useState<readonly Business[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(() => {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    void service.list(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setBusinesses(result);
        setStatus("ready");
      },
      () => {
        if (controller.signal.aborted) return;
        setBusinesses([]);
        setStatus("error");
      },
    );
    return () => controller.abort();
  }, [service, revision]);

  useEffect(() => {
    function revalidate() {
      setRevision((value) => value + 1);
    }
    window.addEventListener("focus", revalidate);
    return () => window.removeEventListener("focus", revalidate);
  }, []);

  function remember(id: string) {
    setSelected(id);
    try {
      localStorage.setItem(storageKey, id);
    } catch {
      /* This session can still select a shop. */
    }
  }

  return (
    <BusinessContext.Provider
      value={{
        status,
        businesses,
        service,
        activeBusiness:
          businesses.find((business) => business.id === selected) ??
          (businesses.length === 1 ? businesses[0] : null),
        select(id) {
          if (
            status === "ready" &&
            businesses.some((business) => business.id === id)
          )
            remember(id);
        },
        refresh(preferId, background = false) {
          if (preferId) remember(preferId);
          if (!background) setStatus("loading");
          setRevision((value) => value + 1);
        },
        forget() {
          setSelected(null);
          setBusinesses([]);
          try {
            localStorage.removeItem(storageKey);
          } catch {
            /* In-memory state was cleared. */
          }
        },
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

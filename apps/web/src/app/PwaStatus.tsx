import { useEffect, useState } from "react";
import { useLocale } from "../i18n/locale";
import { Button } from "../components/ui";

export function PwaStatus() {
  const { locale } = useLocale();
  const [offline, setOffline] = useState(!navigator.onLine);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const change = () => setOffline(!navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  useEffect(() => {
    if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;
    let disposed = false;
    let approved = false;
    let registration: ServiceWorkerRegistration | undefined;
    function onController() {
      if (approved) window.location.reload();
    }
    function onInstalling() {
      const worker = registration?.installing;
      worker?.addEventListener("statechange", () => {
        if (
          !disposed &&
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        )
          setUpdate(worker);
      });
    }
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    void navigator.serviceWorker
      .register("/kural-worker.js")
      .then((result) => {
        if (disposed) return;
        registration = result;
        if (result.waiting) setUpdate(result.waiting);
        result.addEventListener("updatefound", onInstalling);
      })
      .catch(() => {});
    const activate = () => {
      approved = true;
    };
    window.addEventListener("kural-activate-worker", activate);
    return () => {
      disposed = true;
      registration?.removeEventListener("updatefound", onInstalling);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onController,
      );
      window.removeEventListener("kural-activate-worker", activate);
    };
  }, []);
  return (
    <>
      {offline && (
        <p role="status">
          {locale === "ta"
            ? "இணைய இணைப்பு இல்லை. இணைந்த பின் மீண்டும் முயலவும்."
            : "Offline. Reconnect before retrying."}
        </p>
      )}
      {update && (
        <Button
          onClick={() => {
            window.dispatchEvent(new Event("kural-activate-worker"));
            update.postMessage("ACTIVATE_UPDATE");
          }}
        >
          {locale === "ta" ? "புதுப்பிப்பை ஏற்று" : "Reload to update"}
        </Button>
      )}
    </>
  );
}

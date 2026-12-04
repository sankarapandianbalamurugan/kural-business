import { PwaStatus } from "./app/PwaStatus";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { FormNavigationGuard } from "./app/FormNavigationGuard";
import { App } from "./app/App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { LocaleProvider } from "./i18n/LocaleProvider";
import { useLocale } from "./i18n/locale";
import { createLiveServices } from "./lib/liveServices";
import "@fontsource-variable/manrope";
import "@fontsource/noto-sans-tamil/tamil-400.css";
import "@fontsource/noto-sans-tamil/tamil-700.css";
import "./styles/app.css";
import "./styles/reference.css";

const services = (() => {
  try {
    return createLiveServices();
  } catch {
    return null;
  }
})();

function Root() {
  const { t } = useLocale();
  return (
    <ErrorBoundary message={t.error}>
      <PwaStatus />
      <FormNavigationGuard />
      <App
        services={services}
        emailLogin={import.meta.env.VITE_ENABLE_DEV_EMAIL_LOGIN === "true"}
      />
    </ErrorBoundary>
  );
}

const router = createBrowserRouter([{ path: "*", element: <Root /> }]);

const root = document.getElementById("root");
if (!root) throw new Error("Application mount is missing");
createRoot(root).render(
  <StrictMode>
    <LocaleProvider>
      <RouterProvider router={router} />
    </LocaleProvider>
  </StrictMode>,
);

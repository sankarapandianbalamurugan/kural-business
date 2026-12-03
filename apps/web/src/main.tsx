import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./app/App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { LocaleProvider } from "./i18n/LocaleProvider";
import { useLocale } from "./i18n/locale";
import "./styles/app.css";

function Root() {
  const { t } = useLocale();
  return (
    <ErrorBoundary message={t.error}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Application mount is missing");
createRoot(root).render(
  <StrictMode>
    <LocaleProvider>
      <Root />
    </LocaleProvider>
  </StrictMode>,
);

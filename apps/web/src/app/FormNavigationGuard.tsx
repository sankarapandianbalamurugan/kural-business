import { useEffect } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import { useLocale } from "../i18n/locale";

const dirty = new Set<HTMLFormElement>();

export function markFormSaved(form: HTMLFormElement) {
  dirty.delete(form);
}

function hasUnsavedForm() {
  for (const form of dirty) {
    if (!form.isConnected) dirty.delete(form);
  }
  return (
    dirty.size > 0 || Boolean(document.querySelector("[data-unsaved-review]"))
  );
}

export function FormNavigationGuard() {
  const { locale } = useLocale();
  const message =
    locale === "ta"
      ? "சேமிக்காத மாற்றங்கள் இழக்கப்படலாம். வெளியேறவா?"
      : "Leave this form? Unsaved changes may be lost.";
  useEffect(() => {
    function mark(event: Event) {
      const form =
        event.target instanceof HTMLElement && event.target.closest("form");
      if (form && !form.hasAttribute("data-no-draft")) dirty.add(form);
    }
    document.addEventListener("input", mark, true);
    document.addEventListener("change", mark, true);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("change", mark, true);
      dirty.clear();
    };
  }, []);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.key !== nextLocation.key && hasUnsavedForm(),
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(message)) {
      dirty.clear();
      blocker.proceed();
    } else blocker.reset();
  }, [blocker, message]);
  useBeforeUnload((event) => {
    if (hasUnsavedForm()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  return null;
}

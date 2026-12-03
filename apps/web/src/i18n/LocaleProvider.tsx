import { useEffect, useState, type ReactNode } from "react";
import { LocaleContext, type Locale } from "./locale";

const storageKey = "kural-production:locale";
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      return localStorage.getItem(storageKey) === "ta" ? "ta" : "en";
    } catch {
      return "en";
    }
  });
  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(storageKey, locale);
    } catch {
      /* Language still works for this visit. */
    }
  }, [locale]);
  return (
    <LocaleContext.Provider value={{ locale, changeLocale: setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

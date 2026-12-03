import { useEffect, useState, type ReactNode } from "react";
import { LocaleContext, type Locale } from "./locale";

const storageKey = "kural-production:locale";
function readLocale(): Locale | null {
  try {
    const locale = localStorage.getItem(storageKey);
    return locale === "en" || locale === "ta" ? locale : null;
  } catch {
    return null;
  }
}
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState(readLocale);
  const locale = selected ?? "en";
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  function changeLocale(value: Locale) {
    setSelected(value);
    try {
      localStorage.setItem(storageKey, value);
    } catch {
      /* Keep the selection in memory. */
    }
  }
  return (
    <LocaleContext.Provider
      value={{ locale, hasChosen: selected !== null, changeLocale }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

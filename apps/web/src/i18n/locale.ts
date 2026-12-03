import { createContext, useContext } from "react";
import { en } from "./en";
import { ta } from "./ta";

export type Locale = "en" | "ta";
export const messages = { en, ta };
export const LocaleContext = createContext({
  locale: "en" as Locale,
  changeLocale: (_locale: Locale) => {
    void _locale;
  },
});
export function useLocale() {
  const { locale, changeLocale } = useContext(LocaleContext);
  return { locale, changeLocale, t: messages[locale] };
}

import { createContext, useContext } from "react";
import { en } from "./en";
import { ta } from "./ta";

export type Locale = "en" | "ta";
export const messages = { en, ta };
export const LocaleContext = createContext({
  locale: "en" as Locale,
  hasChosen: false,
  changeLocale: (_locale: Locale) => {
    void _locale;
  },
});
export function useLocale() {
  const { locale, hasChosen, changeLocale } = useContext(LocaleContext);
  return { locale, hasChosen, changeLocale, t: messages[locale] };
}

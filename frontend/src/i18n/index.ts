import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "./en";
import hu from "./hu";

i18n
  .use(LanguageDetector)        // auto-detects browser language & localStorage
  .use(initReactI18next)        // passes i18n instance to react-i18next
  .init({
    resources: { en, hu },
    fallbackLng: "en",
    supportedLngs: ["en", "hu"],
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: "language",   // matches your existing localStorage key
    },
    interpolation: {
      escapeValue: false,               // React already escapes by default
    },
    debug: import.meta.env.DEV,         // logs warnings in development only
  });

export default i18n;
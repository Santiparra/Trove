import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as Preference from "../../bindings/github.com/Santiparra/Trove/internal/desktop/language";
import en from "./en";
import es from "./es";

const catalogs = { en, es };
export type MessageKey = keyof typeof en;
export type Language = keyof typeof catalogs;
const defaultLanguage: Language = "en";
export const languages = { en: "English", es: "Español" } satisfies Record<
  Language,
  string
>;

export function isLanguage(value: string): value is Language {
  return Object.hasOwn(catalogs, value);
}

type LanguageContextValue = {
  language: Language;
  t: (key: MessageKey) => string;
  status: "loading" | "ready" | "saving" | "unavailable";
  error: MessageKey | null;
  retry: () => void;
  change: (value: Language) => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("Missing LanguageProvider");
  return value;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [status, setStatus] =
    useState<LanguageContextValue["status"]>("loading");
  const [error, setError] = useState<MessageKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const value = await Preference.Current();
        if (!active) return;
        setLanguage(isLanguage(value) ? value : defaultLanguage);
        setStatus("ready");
      } catch {
        if (!active) return;
        setStatus("unavailable");
        setError("language.loadFailed");
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  async function change(value: Language) {
    if (status !== "ready" || saving.current || value === language) return;
    saving.current = true;
    setStatus("saving");
    setError(null);
    try {
      await Preference.Set(value);
      setLanguage(value);
    } catch {
      setError("language.saveFailed");
    } finally {
      saving.current = false;
      setStatus("ready");
    }
  }

  function retry() {
    if (status !== "unavailable") return;
    setStatus("loading");
    setError(null);
    setAttempt((count) => count + 1);
  }

  return (
    <LanguageContext.Provider
      value={{
        language,
        t: (key) => catalogs[language][key],
        status,
        error,
        retry,
        change,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

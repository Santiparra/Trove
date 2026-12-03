import { backendText } from "./backendText";
import { useInterfaceLocale } from "./LanguageProvider";

export function useBackendText() {
  const { language } = useInterfaceLocale();
  return (value?: string | null) => backendText(language, value ?? "");
}

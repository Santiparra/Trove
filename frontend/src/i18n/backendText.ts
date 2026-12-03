import english from "./backend-en.json";
import type { Language } from "./LanguageProvider";

const messages: Readonly<Record<string, string>> = english;
const prefixes = [
  ["CSV de StoryGraph inválido: ", "Invalid StoryGraph CSV: "],
] as const;

// Translate at display time: persisted messages and provider data stay untouched.
export function backendText(language: Language, value: string): string {
  if (language !== "en" || !value) return value;
  if (Object.hasOwn(messages, value)) return messages[value];
  for (const [source, translated] of prefixes) {
    if (value.startsWith(source))
      return translated + backendText(language, value.slice(source.length));
  }
  if (value.includes("\n"))
    return value
      .split("\n")
      .map((line) => backendText(language, line))
      .join("\n");
  const separator = value.indexOf(": ");
  if (separator >= 0) {
    const suffix = value.slice(separator + 2);
    const translated = backendText(language, suffix);
    if (translated !== suffix)
      return value.slice(0, separator + 2) + translated;
  }
  const rating =
    /^Puntaje de lectura anterior(?: \((\d{4}-\d{2}-\d{2})\))?$/.exec(value);
  if (rating)
    return rating[1]
      ? `Previous reading rating (${rating[1]})`
      : "Previous reading rating";
  return value;
}

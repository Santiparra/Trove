import english from "./backend-en.json";
import spanish from "./backend-es.json";
import type { Language } from "./LanguageProvider";

const catalogs: Record<Language, Readonly<Record<string, string>>> = {
  en: english,
  es: spanish,
};
const prefixes = [
  ["CSV de StoryGraph inválido: ", "Invalid StoryGraph CSV: "],
] as const;

// Translate at display time: persisted messages and provider data stay untouched.
export function backendText(language: Language, value: string): string {
  if (!value) return value;
  const messages = catalogs[language];
  if (Object.hasOwn(messages, value)) return messages[value];
  if (language === "es") {
    const row = /^MyAnimeList row (\d+): (.+)$/.exec(value);
    if (row)
      return `Fila ${row[1]} de MyAnimeList: ${backendText(language, row[2])}`;
    for (const [source, target] of [
      ["episodes watched", "Episodios vistos"],
      ["episode total", "Total de episodios"],
      ["score", "Puntaje"],
      ["chapters read", "Capítulos leídos"],
      ["volumes read", "Volúmenes leídos"],
      ["personal score", "Puntaje personal"],
    ]) {
      if (value.startsWith(`${source}: `))
        return `${target}: ${backendText(language, value.slice(source.length + 2))}`;
    }
    return value;
  }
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

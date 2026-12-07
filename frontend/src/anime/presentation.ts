import {
  formatNumber,
  useInterfaceLocale,
  type Language,
} from "../i18n/LanguageProvider";

export function communityScore(rating: string, language: Language) {
  const [score, scale] = rating.split(" / ");
  const value = Number(score) / (/^100\b/.test(scale ?? "") ? 10 : 1);
  return Number.isFinite(value)
    ? formatNumber(language, value, { maximumFractionDigits: 2 })
    : "—";
}

export const statuses = [
  "watching",
  "upcoming",
  "watched",
  "paused",
  "did-not-finish",
  "to-watch",
];
export const viewingStatus = (status: string) =>
  status === "up-next" || status === "caught-up" ? "to-watch" : status;
export function useAnimeText() {
  const { language } = useInterfaceLocale();
  const tr = (en: string, es: string) => (language === "es" ? es : en);
  const labels = [
    tr("Watching", "Viendo"),
    tr("Upcoming", "Próximamente"),
    tr("Watched", "Visto"),
    tr("Paused", "Pausado"),
    tr("Did not finish", "Sin terminar"),
    tr("To watch", "Por ver"),
  ];
  const statusLabel = (id: string) =>
    labels[statuses.indexOf(viewingStatus(id))] ?? id;
  const seasonLabel = (season?: string) => {
    if (!season) return "";
    const [part, year] = season.toLowerCase().split("_");
    const name = {
      winter: tr("Winter", "Invierno"),
      spring: tr("Spring", "Primavera"),
      summer: tr("Summer", "Verano"),
      fall: tr("Fall", "Otoño"),
    }[part];
    return name ? [name, year].filter(Boolean).join(" ") : season;
  };
  const relationLabel = (kind: string) =>
    ({
      sequel: tr("Sequel", "Secuela"),
      prequel: tr("Prequel", "Precuela"),
      side_story: tr("Side story", "Historia paralela"),
      parent_story: tr("Parent story", "Historia principal"),
      spin_off: tr("Spin-off", "Obra derivada"),
      adaptation: tr("Adaptation", "Adaptación"),
      alternative_version: tr("Alternative version", "Versión alternativa"),
      alternative_setting: tr(
        "Alternative setting",
        "Ambientación alternativa",
      ),
      summary: tr("Recap", "Resumen"),
      full_story: tr("Full story", "Historia completa"),
      other: tr("Other", "Otra relación"),
    })[kind] ?? (kind ? tr("Related title", "Obra relacionada") : "");
  return { tr, statusLabel, seasonLabel, relationLabel, language };
}

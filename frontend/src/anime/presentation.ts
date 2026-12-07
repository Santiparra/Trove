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
  return { tr, statusLabel, language };
}

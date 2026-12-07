import {
  formatNumber,
  message,
  useInterfaceLocale,
  type Language,
} from "../i18n/LanguageProvider";
import type { Rating } from "../../bindings/github.com/Santiparra/Trove/internal/catalog/models";
import { dateLabel } from "./presentation";
import "./rating.css";

const numberLabel = (value: number, language: Language) =>
  formatNumber(language, value, { maximumFractionDigits: 2 });
export const ratingLabel = (
  value: number | null | undefined,
  language: Language = "es",
) =>
  value == null
    ? message(language, "common.unrated")
    : `${numberLabel(value, language)}/10`;

export function ExternalRating({
  rating,
  provider,
  compact = false,
  caption,
  secondary = false,
}: {
  rating?: Rating | null;
  provider: string;
  compact?: boolean;
  caption?: string;
  secondary?: boolean;
}) {
  const { language, t } = useInterfaceLocale();
  const score = rating
    ? numberLabel((rating.value * 10) / rating.scale, language)
    : "—";
  const votes = rating?.votes;
  const quantity =
    votes == null
      ? `— ${t("rating.votes")}`
      : `${formatNumber(language, votes)} ${t(new Intl.PluralRules(language).select(votes) === "one" ? "rating.vote" : "rating.votes")}`;
  const detail = rating
    ? `${provider} · ${ratingLabel((rating.value * 10) / rating.scale, language)}\n${t("rating.original")}: ${formatNumber(language, rating.value, { maximumFractionDigits: 20 })}/${rating.scale}\n${t("rating.retrieved")} ${dateLabel(rating.fetchedAt.slice(0, 10), language)}`
    : `${provider} · ${t("rating.unavailable")}`;
  return (
    <div
      className={`external-rating ${compact ? "is-inline" : "is-badge"} ${secondary ? "is-secondary" : ""}`}
      aria-label={`${t("rating.external")} ${provider}: ${score}/10, ${quantity}`}
      title={detail}
    >
      {caption && <small className="rating-caption">{caption}</small>}
      <strong>{score}</strong>
      <small>{quantity}</small>
    </div>
  );
}

// The selected option is persisted immediately; the parent owns the saved value.
export default function RatingEditor({
  value,
  mode,
  allowAuto = false,
  title: titleOverride,
  label,
  busy,
  onSave,
}: {
  value: number | null | undefined;
  mode?: string;
  allowAuto?: boolean;
  title?: string;
  label?: string;
  busy: boolean;
  onSave: (mode: string, value: number | null) => Promise<boolean>;
}) {
  const { t: translate, language } = useInterfaceLocale();
  const title =
    titleOverride ?? translate("ui.books.ratingeditor.personal-rating");

  const selected =
    allowAuto && mode === "auto"
      ? "auto"
      : value == null || (allowAuto && !mode)
        ? ""
        : String(Math.floor(value));
  const fraction =
    selected !== "" &&
    selected !== "auto" &&
    value != null &&
    Number(selected) < 10
      ? Math.round((value - Math.floor(value)) * 4) / 4
      : 0;
  const descriptions =
    language === "en"
      ? [
          "Appalling",
          "Horrible",
          "Very bad",
          "Bad",
          "Average",
          "Fine",
          "Good",
          "Very good",
          "Great",
          "Masterpiece",
        ]
      : [
          "Pésimo",
          "Horrible",
          "Muy malo",
          "Malo",
          "Regular",
          "Aceptable",
          "Bueno",
          "Muy bueno",
          "Excelente",
          "Obra maestra",
        ];
  return (
    <div className="rating-select" title={title}>
      {label && <span className="rating-select-label">{label}</span>}
      <span className="rating-star" aria-hidden="true">
        ★
      </span>
      <select
        aria-label={title}
        disabled={busy}
        aria-busy={busy}
        value={selected}
        onChange={(event) => {
          const next = event.target.value;
          void onSave(
            next === "auto" ? "auto" : next === "" ? "" : "manual",
            next === "" || next === "auto"
              ? null
              : Math.min(10, Number(next) + fraction),
          );
        }}
      >
        <option value="">{translate("ui.books.ratingeditor.unrated")}</option>
        {allowAuto && <option value="auto">Auto</option>}
        {Array.from({ length: 10 }, (_, i) => 10 - i).map((score) => (
          <option key={score} value={String(score)}>
            ({score}) {descriptions[score - 1]}
          </option>
        ))}
      </select>
      {selected === "auto" ? (
        <output
          className="rating-auto-value"
          aria-label={
            language === "en"
              ? `Automatic result: ${title}`
              : `Resultado automático: ${title}`
          }
          aria-live="polite"
          title={ratingLabel(value, language)}
        >
          {value == null ? "—" : numberLabel(value, language)}
        </output>
      ) : (
        <select
          className="rating-decimal"
          aria-label={
            language === "en"
              ? `${title} decimals`
              : `Decimales de ${title.toLowerCase()}`
          }
          disabled={
            busy || selected === "" || selected === "auto" || selected === "10"
          }
          value={String(fraction)}
          onChange={(event) =>
            void onSave("manual", Number(selected) + Number(event.target.value))
          }
        >
          {[0, 0.25, 0.5, 0.75].map((part) => (
            <option key={part} value={String(part)}>
              {language === "en" ? "." : ","}
              {String(Math.round(part * 100)).padStart(2, "0")}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

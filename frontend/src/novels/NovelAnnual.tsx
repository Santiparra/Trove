import { monthNames, useInterfaceLocale } from "../i18n/LanguageProvider";
import { useState } from "react";
import type { ReadingYear } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import { ratingLabel } from "../books/RatingEditor";

export default function NovelAnnual({
  years,
  busy,
  onNovel,
}: {
  years: ReadingYear[];
  busy: boolean;
  onNovel: (id: string, number: number) => void;
}) {
  const { t: translate, language } = useInterfaceLocale();
  const format = new Intl.NumberFormat(language);
  const score = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const months = monthNames(language);

  const [selected, setSelected] = useState<number>();
  const [metric, setMetric] = useState<"finished" | "pages">("finished");
  const year = years.find(({ year }) => year === selected) ?? years[0];
  if (!year) return null;
  const values = months.map((_, i) => year.months[i]?.[metric] ?? 0);
  const peak = Math.max(...values);
  const completion = year.startedVolumes
    ? Math.round((100 * year.finishedStartedVolumes) / year.startedVolumes)
    : null;
  const ratings = year.ratings ?? [];
  const rated = ratings.reduce((total, bucket) => total + bucket.count, 0);
  const peakRating = Math.max(1, ...ratings.map(({ count }) => count));
  const unit =
    metric === "pages"
      ? translate("ui.novels.novelannual.pages")
      : translate("common.readings");
  return (
    <section
      className="portal-card novel-annual"
      aria-label={translate("ui.novels.novelannual.annual-novel-summary")}
    >
      <div className="card-heading">
        <h2>{translate("ui.novels.novelannual.your-reading-year")}</h2>
        <select
          aria-label={translate("ui.novels.novelannual.reading-year")}
          value={year.year}
          onChange={(event) => setSelected(Number(event.target.value))}
        >
          {years.map(({ year }) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </div>
      <dl className="book-annual-totals">
        <div>
          <dt>
            {translate("ui.novels.novelannual.completed-volume-readings")}
          </dt>
          <dd>{format.format(year.finished)}</dd>
          <small>{translate("ui.novels.novelannual.includes-rereads")}</small>
        </div>
        <div>
          <dt>{translate("ui.novels.novelannual.pages-read")}</dt>
          <dd>{format.format(year.pages)}</dd>
          <small>
            {year.estimated
              ? translate(
                  "ui.novels.novelannual.estimated-at-250-pages",
                  format.format(year.estimated),
                )
              : translate("ui.novels.novelannual.based-on-the-publication")}
          </small>
        </div>
        <div>
          <dt>
            {translate("ui.novels.novelannual.volumes-started-and-finished")}
          </dt>
          <dd>{completion == null ? "—" : `${completion}%`}</dd>
          <small>
            {year.startedVolumes
              ? translate(
                  "ui.novels.novelannual.of-in-the-same-year",
                  year.finishedStartedVolumes,
                  year.startedVolumes,
                )
              : translate("ui.novels.novelannual.no-starts-recorded")}
          </small>
        </div>
      </dl>
      <div className="book-annual-detail novel-annual-detail">
        <section
          aria-label={translate("ui.novels.novelannual.monthly-activity")}
        >
          <div className="card-heading">
            <h3>{translate("ui.novels.novelannual.monthly-activity")}</h3>
            <div
              className="book-metric-options"
              role="group"
              aria-label={translate("ui.novels.novelannual.activity-unit")}
            >
              <button
                type="button"
                className="quiet"
                aria-pressed={metric === "finished"}
                onClick={() => setMetric("finished")}
              >
                {translate("ui.novels.novelannual.volumes")}
              </button>
              <button
                type="button"
                className="quiet"
                aria-pressed={metric === "pages"}
                onClick={() => setMetric("pages")}
              >
                {translate("ui.novels.novelannual.pages-2")}
              </button>
            </div>
          </div>
          <ol className="book-months" aria-label={`${unit} por mes`}>
            {months.map((month, i) => {
              const label = `${month}: ${format.format(values[i])} ${unit}`;
              return (
                <li key={month} title={label} aria-label={label}>
                  <div className="book-month-track" aria-hidden="true">
                    <span
                      data-peak={peak > 0 && values[i] === peak}
                      style={{
                        height: `${peak ? (100 * values[i]) / peak : 0}%`,
                      }}
                    />
                  </div>
                  <span className="book-month-label" aria-hidden="true">
                    {month.slice(0, 3)}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="card-footnote">
            {peak
              ? `${translate("common.peakActivity")}: ${months.filter((_, i) => values[i] === peak).join(", ")} · ${format.format(peak)} ${unit}`
              : translate(
                  "ui.novels.novelannual.no-dated-completions-for-this-year",
                )}
          </p>
        </section>
        <section
          className="book-highlights"
          aria-label={translate("ui.novels.novelannual.volume-highlights")}
        >
          <h3>{translate("ui.novels.novelannual.volume-highlights")}</h3>
          {year.highlights.length ? (
            <ol>
              {year.highlights.map((v) => (
                <li key={`${v.novelID}:${v.number}`}>
                  <button
                    type="button"
                    className="quiet"
                    title={`${v.title} · Vol. ${v.label}`}
                    disabled={busy}
                    onClick={() => onNovel(v.novelID, v.number)}
                  >
                    <span>
                      {v.title} · Vol. {v.label}
                    </span>
                    <strong>{ratingLabel(v.rating, language)}</strong>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="card-footnote">
              {translate(
                "ui.novels.novelannual.completed-volumes-you-rate-will-appear-here",
              )}
            </p>
          )}
        </section>
        <section
          className="novel-rating-breakdown"
          aria-label={translate("ui.novels.novelannual.rating-distribution")}
        >
          <div className="card-heading">
            <h3>{translate("ui.novels.novelannual.volume-ratings")}</h3>
            {year.averageRating != null && (
              <strong className="book-average-rating">
                ★ {ratingLabel(year.averageRating, language)}{" "}
                <small>{translate("ui.novels.novelannual.average")}</small>
              </strong>
            )}
          </div>
          {ratings.length ? (
            <ol
              className="book-rating-buckets"
              aria-label={translate(
                "ui.novels.novelannual.readings-by-personal-rating",
              )}
            >
              {ratings.map(({ rating, count }) => (
                <li
                  key={rating}
                  aria-label={`${score.format(rating)} sobre 10: ${count} lecturas`}
                >
                  <strong aria-hidden="true">{count}</strong>
                  <div className="book-month-track" aria-hidden="true">
                    <span
                      style={{ height: `${(100 * count) / peakRating}%` }}
                    />
                  </div>
                  <small aria-hidden="true">{score.format(rating)}</small>
                </li>
              ))}
            </ol>
          ) : (
            <p className="card-footnote">
              {translate(
                "ui.novels.novelannual.no-personal-ratings-for-this-year-yet",
              )}
            </p>
          )}
          {year.finished > 0 && (
            <p className="card-footnote">
              {rated} {translate("ui.novels.novelannual.rated")}{" "}
              {year.finished - rated}{" "}
              {translate("ui.novels.novelannual.unrated")}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}

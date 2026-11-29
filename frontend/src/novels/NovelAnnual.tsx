import { useState } from "react";
import type { ReadingYear } from "../../bindings/github.com/Santiparra/Trove/internal/novels/models";
import { ratingLabel } from "../books/RatingEditor";

const format = new Intl.NumberFormat("es");
const score = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });
const months = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("es", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, i, 1)),
  ),
);

export default function NovelAnnual({
  years,
  busy,
  onNovel,
}: {
  years: ReadingYear[];
  busy: boolean;
  onNovel: (id: string, number: number) => void;
}) {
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
  const unit = metric === "pages" ? "páginas" : "lecturas";
  return (
    <section
      className="portal-card novel-annual"
      aria-label="Resumen anual de novelas"
    >
      <div className="card-heading">
        <h2>Tu año de lectura</h2>
        <select
          aria-label="Año de lectura"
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
          <dt>Lecturas de volúmenes terminadas</dt>
          <dd>{format.format(year.finished)}</dd>
          <small>Incluye relecturas</small>
        </div>
        <div>
          <dt>Páginas leídas</dt>
          <dd>{format.format(year.pages)}</dd>
          <small>
            {year.estimated
              ? `${format.format(year.estimated)} con estimación de 250 páginas`
              : "Según la publicación"}
          </small>
        </div>
        <div>
          <dt>Volúmenes empezados y terminados</dt>
          <dd>{completion == null ? "—" : `${completion}%`}</dd>
          <small>
            {year.startedVolumes
              ? `${year.finishedStartedVolumes} de ${year.startedVolumes} en el mismo año`
              : "Sin inicios registrados"}
          </small>
        </div>
      </dl>
      <div className="book-annual-detail novel-annual-detail">
        <section aria-label="Actividad mensual">
          <div className="card-heading">
            <h3>Actividad mensual</h3>
            <div
              className="book-metric-options"
              role="group"
              aria-label="Unidad de actividad"
            >
              <button
                type="button"
                className="quiet"
                aria-pressed={metric === "finished"}
                onClick={() => setMetric("finished")}
              >
                Volúmenes
              </button>
              <button
                type="button"
                className="quiet"
                aria-pressed={metric === "pages"}
                onClick={() => setMetric("pages")}
              >
                Páginas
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
              ? `Mayor actividad: ${months.filter((_, i) => values[i] === peak).join(", ")} · ${format.format(peak)} ${unit}`
              : "Sin finalizaciones con fecha registrada para este año."}
          </p>
        </section>
        <section className="book-highlights" aria-label="Volúmenes destacados">
          <h3>Volúmenes destacados</h3>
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
                    <strong>{ratingLabel(v.rating)}</strong>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="card-footnote">
              Los volúmenes terminados que puntúes aparecerán acá.
            </p>
          )}
        </section>
        <section
          className="novel-rating-breakdown"
          aria-label="Distribución de calificaciones"
        >
          <div className="card-heading">
            <h3>Calificaciones de volúmenes</h3>
            {year.averageRating != null && (
              <strong className="book-average-rating">
                ★ {ratingLabel(year.averageRating)} <small>promedio</small>
              </strong>
            )}
          </div>
          {ratings.length ? (
            <ol
              className="book-rating-buckets"
              aria-label="Lecturas por puntaje personal"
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
              Todavía no hay calificaciones personales para este año.
            </p>
          )}
          {year.finished > 0 && (
            <p className="card-footnote">
              {rated} con puntaje · {year.finished - rated} sin puntuar
            </p>
          )}
        </section>
      </div>
    </section>
  );
}

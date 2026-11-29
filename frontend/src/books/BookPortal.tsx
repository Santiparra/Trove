import { useState } from "react";
import type {
  Book,
  Dashboard,
  ReadingYear,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Choice } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import Icon from "../components/Icon";
import CatalogImage from "../catalog/CatalogImage";
import BookCover from "./BookCover";
import { labelFor } from "./presentation";
import { ratingLabel } from "./RatingEditor";
import { readingLabels } from "./readingMedia";
import "./book-portal.css";

const months = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];
const format = new Intl.NumberFormat("es");
const scoreFormat = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });
const languageNames = new Intl.DisplayNames(["es"], { type: "language" });

function languageLabel(code: string) {
  if (!code) return "Sin idioma registrado";
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function ReadingBars({
  entries,
  label,
}: {
  entries: { label: string; count: number }[];
  label: string;
}) {
  const max = Math.max(1, ...entries.map((item) => item.count));
  return (
    <ol className="book-ranking" aria-label={label}>
      {entries.map((item, index) => (
        <li key={index}>
          <div className="book-ranking-label">
            <span>{item.label}</span>
            <strong>{format.format(item.count)}</strong>
          </div>
          <div className="book-ranking-track" aria-hidden="true">
            <span style={{ width: `${(100 * item.count) / max}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function AnnualBreakdown({ year }: { year: ReadingYear }) {
  const ratings = year.ratings ?? [];
  const rated = ratings.reduce((sum, rating) => sum + rating.count, 0);
  const max = Math.max(1, ...ratings.map((rating) => rating.count));
  const languages = year.languages ?? [];
  const authors = year.topAuthors ?? [];
  return (
    <div
      className="book-annual-breakdown"
      aria-label={`Más estadísticas de ${year.year}`}
    >
      <section className="portal-card" aria-label="Autores más leídos">
        <h3>Autores más leídos</h3>
        {authors.length ? (
          <ReadingBars entries={authors} label="Libros distintos por autor" />
        ) : (
          <p className="card-footnote">
            Sin autoría registrada en libros terminados este año.
          </p>
        )}
        {authors.length > 0 && (
          <p className="card-footnote">Libros distintos por autor</p>
        )}
      </section>
      <section
        className="portal-card book-rating-breakdown"
        aria-label="Distribución de calificaciones"
      >
        <div className="card-heading">
          <h3>Distribución de calificaciones</h3>
          {year.averageRating != null && (
            <strong className="book-average-rating">
              ★ {ratingLabel(year.averageRating)} <small>promedio</small>
            </strong>
          )}
        </div>
        {ratings.length ? (
          <ol
            className="book-rating-buckets"
            aria-label="Cantidad de lecturas por puntaje personal"
          >
            {ratings.map(({ rating, count }) => (
              <li
                key={rating}
                aria-label={`${scoreFormat.format(rating)} sobre 10: ${count} ${count === 1 ? "lectura" : "lecturas"}`}
              >
                <strong aria-hidden="true">{count}</strong>
                <div className="book-month-track" aria-hidden="true">
                  <span style={{ height: `${(100 * count) / max}%` }} />
                </div>
                <small aria-hidden="true">{scoreFormat.format(rating)}</small>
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
      <section className="portal-card" aria-label="Idiomas de lectura">
        <h3>Idiomas de lectura</h3>
        {languages.length ? (
          <ReadingBars
            entries={languages.map(({ label, count }) => ({
              label: languageLabel(label),
              count,
            }))}
            label="Lecturas terminadas por idioma"
          />
        ) : (
          <p className="card-footnote">
            Sin lecturas terminadas para este año.
          </p>
        )}
      </section>
    </div>
  );
}

function AnnualReading({
  years,
  busy,
  onBook,
}: {
  years: ReadingYear[];
  busy: boolean;
  onBook: (book: Pick<Book, "id">) => void;
}) {
  const [selectedYear, setSelectedYear] = useState<number>();
  const [metric, setMetric] = useState<"finished" | "pages">("finished");
  const year = years.find((item) => item.year === selectedYear) ?? years[0];
  if (!year) return null;
  const values = year.months.map((m) => m[metric]);
  const peak = Math.max(0, ...values);
  const completion = year.startedBooks
    ? Math.round((100 * year.finishedStartedBooks) / year.startedBooks)
    : null;
  const peakMonths = peak ? months.filter((_, i) => values[i] === peak) : [];
  return (
    <>
      <section className="book-annual portal-card" aria-label="Resumen anual">
        <div className="card-heading">
          <h2>Tu año de lectura</h2>
          <select
            aria-label="Año de lectura"
            value={year.year}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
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
            <dt>Lecturas terminadas</dt>
            <dd>{format.format(year.finished)}</dd>
            <small>Incluye relecturas</small>
          </div>
          <div>
            <dt>Páginas leídas</dt>
            <dd>{format.format(year.pages)}</dd>
            <small>
              {year.estimated
                ? `${format.format(year.estimated)} con páginas estimadas`
                : "Según la edición"}
            </small>
          </div>
          <div>
            <dt>Libros empezados y terminados</dt>
            <dd>{completion == null ? "—" : `${completion}%`}</dd>
            <small>
              {year.startedBooks
                ? `${year.finishedStartedBooks} de ${year.startedBooks} en el mismo año`
                : "Sin inicios registrados"}
            </small>
          </div>
        </dl>
        <div className="book-annual-detail">
          <section aria-label="Actividad mensual" className="book-activity">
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
                  Libros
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
            <ol
              className="book-months"
              aria-label={
                metric === "finished"
                  ? "Lecturas terminadas por mes"
                  : "Páginas leídas por mes"
              }
            >
              {months.map((month, i) => {
                const value = values[i] ?? 0;
                const label = `${month}: ${format.format(value)} ${metric === "finished" ? "lecturas" : "páginas"}`;
                return (
                  <li key={month} title={label} aria-label={label}>
                    <div className="book-month-track" aria-hidden="true">
                      <span
                        data-peak={value > 0 && value === peak}
                        style={{
                          height: `${peak ? (value / peak) * 100 : 0}%`,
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
              {peakMonths.length
                ? `Mayor actividad: ${peakMonths.join(", ")} · ${format.format(peak)} ${metric === "finished" ? "lecturas" : "páginas"}`
                : "Sin finalizaciones con fecha registrada para este año."}
            </p>
            {metric === "pages" && year.estimated > 0 && (
              <p className="card-footnote">
                Se estiman 300 páginas por lectura sin un total de páginas
                disponible.
              </p>
            )}
          </section>
          <section className="book-highlights" aria-label="Destacados del año">
            <h3>Destacados del año</h3>
            {year.highlights.length ? (
              <ol>
                {year.highlights.map((item) => (
                  <li key={item.bookId}>
                    <button
                      type="button"
                      className="quiet"
                      disabled={busy}
                      onClick={() => onBook({ id: item.bookId })}
                    >
                      <span>{item.title}</span>
                      <strong>{ratingLabel(item.rating)}</strong>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="card-footnote">
                Los libros terminados que puntúes aparecerán acá.
              </p>
            )}
          </section>
        </div>
      </section>
      <AnnualBreakdown year={year} />
    </>
  );
}

export default function BookPortal({
  summary,
  statuses,
  busy,
  onList,
  onBook,
}: {
  summary: Dashboard;
  statuses: Choice[];
  busy: boolean;
  onList: (status: string) => void;
  onBook: (book: Pick<Book, "id">) => void;
}) {
  const labels = readingLabels(summary.medium);
  const shelves = [
    {
      title: "Leyendo ahora",
      action: "Ver listado",
      status: "reading",
      books: summary.currentlyReading,
      empty: "No tenés lecturas en curso.",
    },
    {
      title: `Últimos ${labels.plural} leídos`,
      action: "Ver leídos",
      status: "read",
      books: summary.recentlyFinished,
      empty: "Tus finalizaciones con fecha registrada aparecerán acá.",
    },
  ];
  return (
    <div className="book-portal-layout">
      <section className="portal-card book-library-card">
        <div className="card-heading">
          <h2>Tu biblioteca</h2>
          <span>
            {summary.total} {summary.total === 1 ? labels.item : labels.plural}
          </span>
        </div>
        <div className="state-links">
          {summary.counts.map((item) => (
            <button
              key={item.status}
              onClick={() => onList(item.status)}
              disabled={busy}
              aria-label={`${labelFor(statuses, item.status)}: ${item.count}`}
            >
              <span className={`state-dot dot-${item.status}`} />
              <span>{labelFor(statuses, item.status)}</span>
              <strong>{item.count}</strong>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>
        <button
          className="all-books-link"
          onClick={() => onList("")}
          disabled={busy}
        >
          <Icon name="list" size={16} /> Ver todos los {labels.plural}
          <Icon name="chevron" size={15} />
        </button>
      </section>
      <div className="book-portal-shelves">
        {shelves.map(({ title, action, status, books, empty }) => (
          <section
            key={status}
            className="portal-card book-cover-shelf"
            aria-label={title}
          >
            <div className="card-heading">
              <h2>{title}</h2>
              <button
                className="text-action"
                onClick={() => onList(status)}
                disabled={busy}
              >
                {action} <Icon name="chevron" size={14} />
              </button>
            </div>
            {books.length ? (
              <div className="book-shelf-covers">
                {books.slice(0, 5).map((book) => (
                  <button
                    key={book.id}
                    className="cover-button"
                    aria-label={`Abrir ${book.title}`}
                    title={book.title}
                    onClick={() => onBook(book)}
                    disabled={busy}
                  >
                    <BookCover book={book} compact />
                  </button>
                ))}
              </div>
            ) : (
              <p className="card-footnote">{empty}</p>
            )}
            {status === "read" && summary.readWithoutDate > 0 && (
              <p className="card-footnote">
                Sin fecha de finalización: {summary.readWithoutDate}. Siguen en
                tu listado de leídos.
              </p>
            )}
          </section>
        ))}
      </div>
      <AnnualReading years={summary.annual ?? []} busy={busy} onBook={onBook} />
      <section
        className="portal-card book-favorites"
        aria-label="Favoritos de todos los tiempos"
      >
        <div className="card-heading">
          <h2>Favoritos de todos los tiempos</h2>
          <span>{format.format(summary.favorites?.length ?? 0)}</span>
        </div>
        {summary.favorites?.length ? (
          <div className="book-favorite-covers">
            {summary.favorites.map((book) => (
              <button
                key={book.id}
                type="button"
                className="cover-button book-favorite-cover"
                aria-label={`Abrir favorito ${book.title}`}
                title={book.title}
                disabled={busy}
                onClick={() => onBook({ id: book.id })}
              >
                <CatalogImage
                  url={book.coverURL}
                  lazy
                  fallback={
                    <span
                      className="book-favorite-placeholder"
                      aria-hidden="true"
                    >
                      <Icon name="books" size={18} />
                      <span>{book.title}</span>
                    </span>
                  }
                />
              </button>
            ))}
          </div>
        ) : (
          <p className="card-footnote">
            Marcá un libro como favorito para verlo acá.
          </p>
        )}
      </section>
    </div>
  );
}

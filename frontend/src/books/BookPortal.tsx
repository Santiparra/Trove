import {
  monthNames,
  useInterfaceLocale,
  message,
  type Language,
} from "../i18n/LanguageProvider";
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

function languageLabel(code: string, language: Language) {
  if (!code) return message(language, "common.unknownLanguage");
  try {
    return (
      new Intl.DisplayNames([language], { type: "language" }).of(code) ?? code
    );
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
  const { language } = useInterfaceLocale();
  const format = new Intl.NumberFormat(language);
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
  const { t: translate, language } = useInterfaceLocale();
  const scoreFormat = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });

  const ratings = year.ratings ?? [];
  const rated = ratings.reduce((sum, rating) => sum + rating.count, 0);
  const max = Math.max(1, ...ratings.map((rating) => rating.count));
  const languages = year.languages ?? [];
  const authors = year.topAuthors ?? [];
  return (
    <div
      className="book-annual-breakdown"
      aria-label={translate(
        "ui.books.bookportal.more-statistics-for",
        year.year,
      )}
    >
      <section
        className="portal-card"
        aria-label={translate("ui.books.bookportal.most-read-authors")}
      >
        <h3>{translate("ui.books.bookportal.most-read-authors")}</h3>
        {authors.length ? (
          <ReadingBars
            entries={authors}
            label={translate("ui.books.bookportal.distinct-books-per-author")}
          />
        ) : (
          <p className="card-footnote">
            {translate(
              "ui.books.bookportal.no-authors-recorded-for-books-completed-this",
            )}
          </p>
        )}
        {authors.length > 0 && (
          <p className="card-footnote">
            {translate("ui.books.bookportal.distinct-books-per-author")}
          </p>
        )}
      </section>
      <section
        className="portal-card book-rating-breakdown"
        aria-label={translate("ui.books.bookportal.rating-distribution")}
      >
        <div className="card-heading">
          <h3>{translate("ui.books.bookportal.rating-distribution")}</h3>
          {year.averageRating != null && (
            <strong className="book-average-rating">
              ★ {ratingLabel(year.averageRating, language)}{" "}
              <small>{translate("ui.books.bookportal.average")}</small>
            </strong>
          )}
        </div>
        {ratings.length ? (
          <ol
            className="book-rating-buckets"
            aria-label={translate(
              "ui.books.bookportal.readings-by-personal-rating",
            )}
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
            {translate(
              "ui.books.bookportal.no-personal-ratings-for-this-year-yet",
            )}
          </p>
        )}
        {year.finished > 0 && (
          <p className="card-footnote">
            {rated} {translate("ui.books.bookportal.rated")}{" "}
            {year.finished - rated} {translate("ui.books.bookportal.unrated")}
          </p>
        )}
      </section>
      <section
        className="portal-card"
        aria-label={translate("ui.books.bookportal.reading-languages")}
      >
        <h3>{translate("ui.books.bookportal.reading-languages")}</h3>
        {languages.length ? (
          <ReadingBars
            entries={languages.map(({ label, count }) => ({
              label: languageLabel(label, language),
              count,
            }))}
            label={translate(
              "ui.books.bookportal.completed-readings-by-language",
            )}
          />
        ) : (
          <p className="card-footnote">
            {translate("ui.books.bookportal.no-completed-readings-this-year")}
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
  const { t: translate, language } = useInterfaceLocale();
  const format = new Intl.NumberFormat(language);
  const months = monthNames(language);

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
      <section
        className="book-annual portal-card"
        aria-label={translate("ui.books.bookportal.annual-summary")}
      >
        <div className="card-heading">
          <h2>{translate("ui.books.bookportal.your-reading-year")}</h2>
          <select
            aria-label={translate("ui.books.bookportal.reading-year")}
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
            <dt>{translate("ui.books.bookportal.completed-readings")}</dt>
            <dd>{format.format(year.finished)}</dd>
            <small>{translate("ui.books.bookportal.includes-rereads")}</small>
          </div>
          <div>
            <dt>{translate("ui.books.bookportal.pages-read")}</dt>
            <dd>{format.format(year.pages)}</dd>
            <small>
              {year.estimated
                ? translate(
                    "ui.books.bookportal.with-estimated-pages",
                    format.format(year.estimated),
                  )
                : translate("ui.books.bookportal.based-on-the-edition")}
            </small>
          </div>
          <div>
            <dt>
              {translate("ui.books.bookportal.books-started-and-finished")}
            </dt>
            <dd>{completion == null ? "—" : `${completion}%`}</dd>
            <small>
              {year.startedBooks
                ? translate(
                    "ui.books.bookportal.of-in-the-same-year",
                    year.finishedStartedBooks,
                    year.startedBooks,
                  )
                : translate("ui.books.bookportal.no-starts-recorded")}
            </small>
          </div>
        </dl>
        <div className="book-annual-detail">
          <section
            aria-label={translate("ui.books.bookportal.monthly-activity")}
            className="book-activity"
          >
            <div className="card-heading">
              <h3>{translate("ui.books.bookportal.monthly-activity")}</h3>
              <div
                className="book-metric-options"
                role="group"
                aria-label={translate("ui.books.bookportal.activity-unit")}
              >
                <button
                  type="button"
                  className="quiet"
                  aria-pressed={metric === "finished"}
                  onClick={() => setMetric("finished")}
                >
                  {translate("ui.books.bookportal.books")}
                </button>
                <button
                  type="button"
                  className="quiet"
                  aria-pressed={metric === "pages"}
                  onClick={() => setMetric("pages")}
                >
                  {translate("ui.books.bookportal.pages")}
                </button>
              </div>
            </div>
            <ol
              className="book-months"
              aria-label={
                metric === "finished"
                  ? translate("ui.books.bookportal.completed-readings-by-month")
                  : translate("ui.books.bookportal.pages-read-by-month")
              }
            >
              {months.map((month, i) => {
                const value = values[i] ?? 0;
                const label = `${month}: ${format.format(value)} ${metric === "finished" ? translate("common.readings") : translate("ui.books.bookportal.pages-2")}`;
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
                ? `${translate("common.peakActivity")}: ${peakMonths.join(", ")} · ${format.format(peak)} ${metric === "finished" ? translate("common.readings") : translate("ui.books.bookportal.pages-2")}`
                : translate(
                    "ui.books.bookportal.no-dated-completions-for-this-year",
                  )}
            </p>
            {metric === "pages" && year.estimated > 0 && (
              <p className="card-footnote">
                {translate(
                  "ui.books.bookportal.readings-without-a-page-count-are-estimated",
                )}
              </p>
            )}
          </section>
          <section
            className="book-highlights"
            aria-label={translate("ui.books.bookportal.this-year-s-highlights")}
          >
            <h3>{translate("ui.books.bookportal.this-year-s-highlights")}</h3>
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
                      <strong>{ratingLabel(item.rating, language)}</strong>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="card-footnote">
                {translate(
                  "ui.books.bookportal.completed-books-you-rate-will-appear-here",
                )}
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
  const { t: translate, language } = useInterfaceLocale();
  const format = new Intl.NumberFormat(language);

  const labels = readingLabels(summary.medium, language);
  const shelves = [
    {
      title: translate("ui.books.bookportal.currently-reading"),
      action: translate("ui.books.bookportal.view-list"),
      status: "reading",
      books: summary.currentlyReading,
      empty: translate("ui.books.bookportal.no-readings-in-progress"),
    },
    {
      title: translate("books.recent", labels.plural),
      action: translate("ui.books.bookportal.view-read-books"),
      status: "read",
      books: summary.recentlyFinished,
      empty: translate(
        "ui.books.bookportal.readings-with-a-recorded-finish-date-will",
      ),
    },
  ];
  return (
    <div className="book-portal-layout">
      <section className="portal-card book-library-card">
        <div className="card-heading">
          <h2>{translate("ui.books.bookportal.your-library")}</h2>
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
              aria-label={`${labelFor(statuses, item.status, language)}: ${item.count}`}
            >
              <span className={`state-dot dot-${item.status}`} />
              <span>{labelFor(statuses, item.status, language)}</span>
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
          <Icon name="list" size={16} />{" "}
          {translate("ui.books.bookportal.view-all")} {labels.plural}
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
                    aria-label={translate(
                      "ui.books.bookportal.open",
                      book.title,
                    )}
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
                {translate("ui.books.bookportal.no-finish-date")}{" "}
                {summary.readWithoutDate}
                {translate("ui.books.bookportal.they-remain-in-your-read-list")}
              </p>
            )}
          </section>
        ))}
      </div>
      <AnnualReading years={summary.annual ?? []} busy={busy} onBook={onBook} />
      <section
        className="portal-card book-favorites"
        aria-label={translate("ui.books.bookportal.all-time-favorites")}
      >
        <div className="card-heading">
          <h2>{translate("ui.books.bookportal.all-time-favorites")}</h2>
          <span>{format.format(summary.favorites?.length ?? 0)}</span>
        </div>
        {summary.favorites?.length ? (
          <div className="book-favorite-covers">
            {summary.favorites.map((book) => (
              <button
                key={book.id}
                type="button"
                className="cover-button book-favorite-cover"
                aria-label={translate(
                  "ui.books.bookportal.open-favorite",
                  book.title,
                )}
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
            {translate("ui.books.bookportal.mark-a-book-as-a-favorite-to")}
          </p>
        )}
      </section>
    </div>
  );
}

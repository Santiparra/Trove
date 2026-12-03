import { useBackendText } from "../i18n/useBackendText";
import { useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useState, type ReactNode } from "react";
import type {
  Book,
  Series,
  ReadingInput,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Info } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import Icon from "../components/Icon";
import StatusSelect from "./StatusSelect";
import { dateLabel } from "./presentation";
import { readingLabels } from "./readingMedia";
import BookProfile from "./BookProfile";
import ReadingHistory from "./ReadingHistory";
import RatingEditor from "./RatingEditor";
import ClassificationEditor from "../catalog/ClassificationEditor";
import type { Input as ClassificationInput } from "../../bindings/github.com/Santiparra/Trove/internal/classification/models";

export default function BookDetails({
  book,
  info,
  busy,
  onBack,
  onEdit,
  onDelete,
  onStatus,
  onSeries,
  onSearch,
  onFavorite,
  onOwned,
  onNotes,
  onDirty,
  onCatalog,
  onRefresh,
  onUnlink,
  editions,
  localOnly,
  onReading,
  onReread,
  onClassification,
  onFilterTerm,
}: {
  book: Book;
  info: Info;
  busy: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: (book: Book) => void;
  onStatus: (book: Book, status: string) => void;
  onSeries: (series: Series) => void;
  onSearch: (query: string) => void;
  onFavorite: (book: Book, value: boolean) => void;
  onOwned: (book: Book, value: boolean) => void;
  onNotes: (book: Book, notes: string) => Promise<unknown>;
  onReading: (input: ReadingInput) => Promise<boolean>;
  onReread: () => void;
  onClassification: (input: ClassificationInput) => Promise<boolean>;
  onFilterTerm: (kind: "genres" | "tags", name: string) => void;
  onDirty: (value: boolean) => void;
  onCatalog: () => void;
  onRefresh: () => void;
  onUnlink: () => void;
  editions?: ReactNode;
  localOnly: boolean;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const [notes, setNotes] = useState(book.notes);
  const [readingDirty, setReadingDirty] = useState(false);
  const [classificationDirty, setClassificationDirty] = useState(false);
  const labels = readingLabels(book.medium, language);
  useEffect(() => setNotes(book.notes), [book.id, book.notes]);
  useEffect(
    () => onDirty(notes !== book.notes || readingDirty || classificationDirty),
    [notes, book, readingDirty, classificationDirty, onDirty],
  );
  return (
    <BookProfile
      classification={
        <ClassificationEditor
          compact
          key={book.id}
          title={translate("ui.books.bookdetails.genres-and-tags")}
          manual={book.classification}
          effective={book.effectiveClassification}
          busy={busy}
          onSave={onClassification}
          onFilter={onFilterTerm}
          onDirty={setClassificationDirty}
        />
      }
      metadataLast
      beforeBody={
        !!book.edition.catalog?.warnings?.length && (
          <ul className="catalog-warnings">
            {book.edition.catalog.warnings.map((warning, index) => (
              <li key={index}>{displayBackend(warning)}</li>
            ))}
          </ul>
        )
      }
      book={book}
      busy={busy}
      onBack={onBack}
      onSeries={onSeries}
      onSearch={onSearch}
      management={
        <>
          <StatusSelect
            book={book}
            options={info.statuses}
            disabled={busy}
            onChange={onStatus}
          />
          <RatingEditor
            key={`${book.id}-${book.cycle.id}`}
            value={book.cycle.rating}
            busy={busy}
            onSave={(_, rating) =>
              onReading({
                id: book.cycle.id,
                status: book.cycle.status,
                startedOn: book.cycle.startedOn,
                finishedOn: book.cycle.finishedOn,
                rating,
                edition: book.cycle.edition || null,
              })
            }
          />
          <div className="personal-flags">
            <button
              className={`flag-button ${book.favorite ? "is-active" : ""}`}
              aria-pressed={book.favorite}
              disabled={busy}
              onClick={() => onFavorite(book, !book.favorite)}
            >
              <Icon name="star" size={16} />{" "}
              {translate("ui.books.bookdetails.favorite")}
            </button>
            <button
              className={`flag-button ${book.edition.owned ? "is-active" : ""}`}
              aria-pressed={book.edition.owned}
              disabled={busy}
              onClick={() => onOwned(book, !book.edition.owned)}
            >
              <Icon name="check" size={16} />{" "}
              {translate("ui.books.bookdetails.owned")}
            </button>
          </div>
          <button className="secondary" onClick={onEdit} disabled={busy}>
            <Icon name="edit" size={16} /> {labels.edit}
          </button>
          {book.medium === "books" && (
            <>
              <button
                className="quiet"
                disabled={busy || localOnly}
                onClick={onCatalog}
              >
                {book.edition.catalog
                  ? translate("ui.books.bookdetails.change-linked-edition")
                  : translate("ui.books.bookdetails.link-catalog-edition")}
              </button>
              {book.edition.catalog && (
                <>
                  <button
                    className="quiet"
                    disabled={busy || localOnly}
                    onClick={onRefresh}
                  >
                    {translate("ui.books.bookdetails.refresh-metadata")}
                  </button>
                  <button className="quiet" disabled={busy} onClick={onUnlink}>
                    {translate("ui.books.bookdetails.unlink-catalog")}
                  </button>
                </>
              )}
            </>
          )}
          <button
            className="quiet danger-text"
            disabled={busy}
            onClick={() => onDelete(book)}
          >
            <Icon name="trash" size={16} />{" "}
            {translate("ui.books.bookdetails.delete")} {labels.item}
          </button>
          <dl className="profile-facts personal-dates">
            <dt>{translate("ui.books.bookdetails.added")}</dt>
            <dd>{dateLabel(book.addedOn, language)}</dd>
            <dt>{translate("ui.books.bookdetails.started")}</dt>
            <dd>{dateLabel(book.cycle.startedOn, language)}</dd>
            <dt>{translate("ui.books.bookdetails.finished")}</dt>
            <dd>{dateLabel(book.cycle.finishedOn, language)}</dd>
          </dl>
        </>
      }
    >
      {editions}
      <div className="reading-panels reading-panels-two">
        <section className="portal-card profile-notes">
          <div className="card-heading">
            <h2>{translate("ui.books.bookdetails.personal-notes")}</h2>
            <button
              className="small-save"
              disabled={busy || notes === book.notes}
              onClick={() => void onNotes(book, notes)}
            >
              {translate("ui.books.bookdetails.save-notes")}
            </button>
          </div>
          <label className="inline-notes">
            <span className="sr-only">
              {translate("ui.books.bookdetails.personal-notes-for-the")}{" "}
              {labels.item}
            </span>
            <textarea
              value={notes}
              disabled={busy}
              rows={4}
              placeholder={translate(
                "ui.books.bookdetails.your-impressions-ideas-or-reminders",
              )}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </section>
        <ReadingHistory
          key={book.id}
          current={book.cycle}
          history={book.history}
          info={info}
          busy={busy}
          onSave={onReading}
          onReread={onReread}
          onDirty={setReadingDirty}
        />
      </div>
    </BookProfile>
  );
}

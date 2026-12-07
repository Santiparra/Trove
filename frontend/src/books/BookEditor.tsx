import { useBackendText } from "../i18n/useBackendText";
import { choiceLabel, useInterfaceLocale } from "./../i18n/LanguageProvider";
import { useEffect, useState, type FormEvent } from "react";
import {
  Input,
  type Book,
  type Series,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Info } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import Icon from "../components/Icon";
import { readingLabels } from "./readingMedia";

type Draft = {
  id: string;
  title: string;
  authors: string;
  seriesName: string;
  seriesPosition: string;
  language: string;
  format: string;
  identifier: string;
  status: string;
  notes: string;
  addedOn: string;
  startedOn: string;
  finishedOn: string;
  favorite: boolean;
  owned: boolean;
};

function initialDraft(book: Book | null): Draft {
  return book
    ? {
        id: book.id,
        title: book.title,
        authors: book.authors.join("\n"),
        seriesName: book.series?.name ?? "",
        seriesPosition: book.series?.position?.toString() ?? "",
        language: book.edition.language,
        format: book.edition.format,
        identifier: book.edition.identifier,
        status: book.cycle.status,
        notes: book.notes,
        addedOn: book.addedOn,
        startedOn: book.cycle.startedOn,
        finishedOn: book.cycle.finishedOn,
        favorite: book.favorite,
        owned: book.edition.owned,
      }
    : {
        id: "",
        title: "",
        authors: "",
        seriesName: "",
        seriesPosition: "",
        language: "",
        format: "",
        identifier: "",
        status: "to-read",
        notes: "",
        addedOn: "",
        startedOn: "",
        finishedOn: "",
        favorite: false,
        owned: false,
      };
}

export default function BookEditor({
  medium,
  book,
  info,
  series,
  busy,
  error,
  onCancel,
  onSave,
  onDirty,
}: {
  medium: string;
  book: Book | null;
  info: Info;
  series: Series[];
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (input: Input) => Promise<void>;
  onDirty: (dirty: boolean) => void;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();

  const labels = readingLabels(medium, language);
  const [initial] = useState(() => JSON.stringify(initialDraft(book)));
  const [draft, setDraft] = useState(() => initialDraft(book));
  useEffect(() => {
    onDirty(JSON.stringify(draft) !== initial);
  }, [draft, initial, onDirty]);
  const change = <K extends keyof Draft>(field: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));
  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    void onSave(
      new Input({
        ...draft,
        medium,
        authors: draft.authors.split("\n"),
        seriesPosition:
          draft.seriesPosition === "" ? null : Number(draft.seriesPosition),
        startedOnEdited:
          draft.startedOn !== (JSON.parse(initial) as Draft).startedOn,
        finishedOnEdited:
          draft.finishedOn !== (JSON.parse(initial) as Draft).finishedOn,
      }),
    );
  }
  return (
    <section
      className="editor-page"
      aria-label={book ? labels.edit : labels.add}
    >
      <button className="back-link" onClick={onCancel} disabled={busy}>
        <Icon name="arrow" size={17} /> {translate("ui.books.bookeditor.back")}
      </button>
      <header className="page-heading">
        <div>
          <p className="eyebrow">
            {translate("ui.books.bookeditor.manual-entry-no-provider")}
          </p>
          <h1>
            {book ? labels.edit : labels.add}
            <span className="heading-dot">.</span>
          </h1>
          <p>
            {translate(
              "ui.books.bookeditor.only-the-title-is-required-you-can",
            )}
          </p>
        </div>
      </header>
      <form onSubmit={save}>
        <div className="form-grid">
          <fieldset disabled={busy} className="form-card">
            <legend>{translate("ui.books.bookeditor.identification")}</legend>
            <label>
              {translate("ui.books.bookeditor.title")}{" "}
              <span className="required">*</span>
              <input
                autoFocus
                required
                value={draft.title}
                onChange={(e) => change("title", e.target.value)}
                placeholder={translate("ui.books.bookeditor.title")}
              />
            </label>
            <label>
              {translate("ui.books.bookeditor.author-or-authors")}
              <textarea
                rows={3}
                value={draft.authors}
                onChange={(e) => change("authors", e.target.value)}
                placeholder={translate("ui.books.bookeditor.one-name-per-line")}
              />
              <small>
                {translate(
                  "ui.books.bookeditor.one-author-per-line-you-can-fill",
                )}
              </small>
            </label>
            <div className="form-row series-fields">
              <label>
                {translate("ui.books.bookeditor.series")}
                <input
                  list="series-options"
                  value={draft.seriesName}
                  onChange={(e) => change("seriesName", e.target.value)}
                  placeholder={translate("ui.books.bookeditor.no-series")}
                />
                <datalist id="series-options">
                  {series.map((group) => (
                    <option key={group.id} value={group.name} />
                  ))}
                </datalist>
              </label>
              <label>
                {translate("ui.books.bookeditor.position")}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={draft.seriesPosition}
                  onChange={(e) => change("seriesPosition", e.target.value)}
                  placeholder={language === "en" ? "e.g. 1" : "Ej. 1"}
                />
              </label>
            </div>
            <small>
              {translate(
                "ui.books.bookeditor.choose-an-existing-series-or-enter-a",
              )}
            </small>
          </fieldset>

          <fieldset disabled={busy} className="form-card">
            <legend>
              {translate("ui.books.bookeditor.edition")}{" "}
              <span>{translate("ui.books.bookeditor.optional")}</span>
            </legend>
            <div className="form-row">
              <label>
                {translate("ui.books.bookeditor.language")}
                <input
                  value={draft.language}
                  onChange={(e) => change("language", e.target.value)}
                  placeholder={translate("ui.books.bookeditor.e-g-english")}
                />
              </label>
              <label>
                {translate("ui.books.bookeditor.format")}
                <select
                  value={draft.format}
                  onChange={(e) => change("format", e.target.value)}
                >
                  {info.formats.map((option) => (
                    <option key={option.value} value={option.value}>
                      {choiceLabel(
                        language,
                        "format",
                        option.value,
                        option.label,
                      )}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              {translate("ui.books.bookeditor.isbn-identifier")}
              <input
                value={draft.identifier}
                onChange={(e) => change("identifier", e.target.value)}
                placeholder={translate(
                  "ui.books.bookeditor.not-required-to-save",
                )}
              />
            </label>
            <p className="field-help">
              {translate(
                "ui.books.bookeditor.this-edition-is-local-you-can-add",
              )}
            </p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={draft.owned}
                onChange={(event) => change("owned", event.target.checked)}
              />{" "}
              {translate("ui.books.bookeditor.owned")}
            </label>
          </fieldset>

          <fieldset disabled={busy} className="form-card">
            <legend>{translate("ui.books.bookeditor.your-reading")}</legend>
            <label>
              {translate("ui.books.bookeditor.status")}
              <select
                value={draft.status}
                onChange={(e) => change("status", e.target.value)}
              >
                {info.statuses.map((option) => (
                  <option key={option.value} value={option.value}>
                    {choiceLabel(
                      language,
                      "status",
                      option.value,
                      option.label,
                    )}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                {translate("ui.books.bookeditor.started")}
                <input
                  type="date"
                  value={draft.startedOn}
                  onChange={(e) => change("startedOn", e.target.value)}
                />
              </label>
              <label>
                {translate("ui.books.bookeditor.finished")}
                <input
                  type="date"
                  value={draft.finishedOn}
                  min={draft.startedOn || undefined}
                  onChange={(e) => change("finishedOn", e.target.value)}
                />
              </label>
            </div>
            <label>
              {translate("ui.books.bookeditor.added-on")}
              <input
                type="date"
                value={draft.addedOn}
                onChange={(e) => change("addedOn", e.target.value)}
              />
              <small>
                {book
                  ? translate("ui.books.bookeditor.date-added-to-your-library")
                  : translate(
                      "ui.books.bookeditor.leave-it-blank-to-use-today-s",
                    )}
              </small>
            </label>
          </fieldset>

          <fieldset disabled={busy} className="form-card">
            <legend>{translate("ui.books.bookeditor.personal-notes")}</legend>
            <label className="check-row">
              <input
                type="checkbox"
                checked={draft.favorite}
                onChange={(event) => change("favorite", event.target.checked)}
              />{" "}
              {translate("ui.books.bookeditor.mark-as-favorite")}
            </label>
            <label className="notes-label">
              {translate("ui.books.bookeditor.your-impressions")}
              <textarea
                rows={9}
                value={draft.notes}
                onChange={(e) => change("notes", e.target.value)}
                placeholder={translate(
                  "ui.books.bookeditor.what-this-story-left-you-with-ideas",
                )}
              />
            </label>
          </fieldset>
        </div>
        {error && (
          <div className="error-banner" role="alert">
            {displayBackend(error)}
          </div>
        )}
        <div className="editor-actions">
          <span>
            {translate("ui.books.bookeditor.saved-only-in-this-local-library")}
          </span>
          <button
            type="button"
            className="quiet"
            onClick={onCancel}
            disabled={busy}
          >
            {translate("ui.books.bookeditor.cancel")}
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy
              ? language === "en"
                ? "Saving…"
                : "Guardando…"
              : language === "en"
                ? `Save ${labels.item}`
                : `Guardar ${labels.item}`}
          </button>
        </div>
      </form>
    </section>
  );
}

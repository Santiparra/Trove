import { useBackendText } from "../i18n/useBackendText";
import { choiceLabel, useInterfaceLocale } from "../i18n/LanguageProvider";
import { useEffect, useState } from "react";
import type {
  Cycle,
  ReadingInput,
} from "../../bindings/github.com/Santiparra/Trove/internal/books/models";
import type { Info } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { dateLabel, errorMessage } from "./presentation";
import "./reading-history.css";
import { ratingLabel } from "./RatingEditor";

export function hasReading(c: Cycle) {
  return !!(
    c.startedOn ||
    c.finishedOn ||
    c.rating != null ||
    ["reading", "read", "paused", "did-not-finish"].includes(c.status)
  );
}

export default function ReadingHistory({
  current,
  history = [],
  info,
  busy,
  onSave,
  onDirty,
  onReread,
  canReread,
  rereadLabel: rereadLabelOverride,
  title: titleOverride,
  allowAdd = true,
  editableCurrent = true,
  labels = {},
}: {
  current: Cycle;
  history?: Cycle[];
  info: Info;
  busy: boolean;
  onSave: (input: ReadingInput) => Promise<boolean>;
  onDirty: (dirty: boolean) => void;
  onReread?: () => void;
  canReread?: boolean;
  rereadLabel?: string;
  title?: string;
  allowAdd?: boolean;
  editableCurrent?: boolean;
  labels?: Record<string, string>;
}) {
  const displayBackend = useBackendText();

  const { t: translate, language } = useInterfaceLocale();
  const rereadLabel =
    rereadLabelOverride ?? translate("ui.books.readinghistory.reread");
  const title =
    titleOverride ?? translate("ui.books.readinghistory.reading-history");

  const [draft, setDraft] = useState<ReadingInput | null>(null);
  const [baseline, setBaseline] = useState("");
  const [error, setError] = useState("");
  const dirty = !!draft && JSON.stringify(draft) !== baseline;
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const previous = [...history]
    .reverse()
    .sort((a, b) =>
      (b.finishedOn || b.startedOn).localeCompare(a.finishedOn || a.startedOn),
    );
  const readings = [current, ...previous];
  const automaticDraft = !!readings.find((c) => c.id === draft?.id)
    ?.ratingAutomatic;
  const count = readings.filter(hasReading).length;
  function edit(c?: Cycle) {
    const value: ReadingInput = {
      id: c?.id || "",
      status: c?.status || "read",
      startedOn: c?.startedOn || "",
      finishedOn: c?.finishedOn || "",
      rating: c?.rating ?? null,
      edition: c?.edition ? { ...c.edition } : null,
    };
    setDraft(value);
    setBaseline(JSON.stringify(value));
    setError("");
  }
  function field<K extends keyof ReadingInput>(key: K, value: ReadingInput[K]) {
    setDraft((old) => old && { ...old, [key]: value });
  }
  return (
    <section className="reading-history portal-card" aria-label={title}>
      <div className="card-heading">
        <h2>{title}</h2>
        {onReread &&
          (canReread ??
            (current.status === "read" ||
              (current.status === "did-not-finish" &&
                history.some((c) => c.status === "read")))) && (
            <button
              className="secondary"
              disabled={busy || !!draft}
              onClick={onReread}
            >
              {rereadLabel}
            </button>
          )}
      </div>
      <details open={!!draft || undefined}>
        <summary>
          {translate("ui.books.readinghistory.history")}{" "}
          {new Intl.NumberFormat(language).format(count)}{" "}
          {translate(
            new Intl.PluralRules(language).select(count) === "one"
              ? "common.reading"
              : "common.readings",
          )}
          {count > 1
            ? ` · ${new Intl.NumberFormat(language).format(count - 1)} ${translate(new Intl.PluralRules(language).select(count - 1) === "one" ? "common.reread" : "common.rereads")}`
            : ""}
        </summary>
        <ol className="reading-history-list">
          {readings.map((c, index) => (
            <li key={c.id}>
              <div>
                <strong>
                  {labels[c.id] ||
                    (index === 0
                      ? translate(
                          "ui.books.readinghistory.current-most-recent-reading",
                        )
                      : translate("ui.books.readinghistory.previous-reading"))}
                </strong>
                <span>
                  {choiceLabel(
                    language,
                    "status",
                    c.status,
                    info.statuses.find((s) => s.value === c.status)?.label ??
                      c.status,
                  )}{" "}
                  · {dateLabel(c.startedOn, language)} →{" "}
                  {dateLabel(c.finishedOn, language)}
                </span>
                {c.rating != null && (
                  <span>
                    {translate("ui.books.readinghistory.rating")}{" "}
                    {ratingLabel(c.rating, language)}
                    {c.ratingAutomatic ? " · Auto (guardado)" : ""}
                  </span>
                )}
                {c.edition && (
                  <small>
                    {[
                      c.edition.language,
                      info.formats.find((f) => f.value === c.edition?.format)
                        ?.label,
                      c.edition.identifier,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </div>
              {(index > 0 || editableCurrent) && (
                <button
                  className="quiet"
                  disabled={busy || !!draft}
                  onClick={() => edit(c)}
                  aria-label={`Corregir lectura ${index === 0 ? "actual" : c.id}`}
                >
                  {translate("ui.books.readinghistory.edit")}
                </button>
              )}
            </li>
          ))}
        </ol>
        {allowAdd && (
          <button
            className="secondary"
            disabled={busy || !!draft}
            onClick={() => edit()}
          >
            {translate("ui.books.readinghistory.add-past-reading")}
          </button>
        )}
        {draft && (
          <form
            className="reading-history-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setError("");
              try {
                if (await onSave(draft)) {
                  setDraft(null);
                  onDirty(false);
                }
              } catch (reason) {
                setError(errorMessage(reason));
              }
            }}
          >
            <h3>
              {draft.id
                ? translate("ui.books.readinghistory.edit-reading")
                : translate("ui.books.readinghistory.add-past-reading")}
            </h3>
            <p className="management-hint">
              {translate(
                "ui.books.readinghistory.dates-may-be-left-blank-editing-a",
              )}
            </p>
            <div className="reading-history-fields">
              <label>
                {translate("ui.books.readinghistory.reading-status")}
                <select
                  disabled={busy}
                  value={draft.status}
                  onChange={(e) => field("status", e.target.value)}
                >
                  {info.statuses
                    .filter(
                      (s) =>
                        draft.id ||
                        ["read", "did-not-finish"].includes(s.value),
                    )
                    .map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {translate("ui.books.readinghistory.reading-start-date")}
                <input
                  type="date"
                  disabled={busy}
                  value={draft.startedOn}
                  onChange={(e) => field("startedOn", e.target.value)}
                />
              </label>
              <label>
                {translate("ui.books.readinghistory.reading-finish-date")}
                <input
                  type="date"
                  disabled={busy}
                  value={draft.finishedOn}
                  onChange={(e) => field("finishedOn", e.target.value)}
                />
              </label>
              <label>
                {translate("ui.books.readinghistory.reading-rating")}
                <input
                  type="number"
                  min="1"
                  max="10"
                  step="0.25"
                  disabled={busy || automaticDraft}
                  value={
                    automaticDraft && draft.rating != null
                      ? Number(draft.rating.toFixed(2))
                      : (draft.rating ?? "")
                  }
                  placeholder={translate("ui.books.readinghistory.unrated")}
                  onChange={(e) =>
                    field(
                      "rating",
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                />
              </label>
              {allowAdd && (
                <>
                  <label>
                    {translate("ui.books.readinghistory.language-read")}
                    <input
                      disabled={busy}
                      value={draft.edition?.language || ""}
                      onChange={(e) =>
                        field("edition", {
                          language: e.target.value,
                          format: draft.edition?.format || "",
                          identifier: draft.edition?.identifier || "",
                        })
                      }
                    />
                  </label>
                  <label>
                    {translate("ui.books.readinghistory.format-read")}
                    <select
                      disabled={busy}
                      value={draft.edition?.format || ""}
                      onChange={(e) =>
                        field("edition", {
                          language: draft.edition?.language || "",
                          format: e.target.value,
                          identifier: draft.edition?.identifier || "",
                        })
                      }
                    >
                      {info.formats.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {translate("ui.books.readinghistory.isbn-identifier-read")}
                    <input
                      disabled={busy}
                      value={draft.edition?.identifier || ""}
                      onChange={(e) =>
                        field("edition", {
                          language: draft.edition?.language || "",
                          format: draft.edition?.format || "",
                          identifier: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}
            </div>
            {error && <p role="alert">{displayBackend(error)}</p>}
            <div className="catalog-actions">
              <button type="submit" className="primary" disabled={busy}>
                {translate("ui.books.readinghistory.save-reading")}
              </button>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  onDirty(false);
                }}
              >
                {translate("ui.books.readinghistory.cancel")}
              </button>
            </div>
          </form>
        )}
      </details>
    </section>
  );
}

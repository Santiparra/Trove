import { useEffect, useState, type FormEvent } from "react";
import * as Manga from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manga";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import { errorMessage } from "../books/presentation";
import RatingEditor, { ratingLabel } from "../books/RatingEditor";
import Icon from "../components/Icon";
import { useInterfaceLocale, type MessageKey } from "../i18n/LanguageProvider";
import { useBackendText } from "../i18n/useBackendText";
import { useManhwaSort } from "../manhwa/ManhwaSort";
import "./manga.css";
import MangaCatalog, { CatalogDetails } from "./MangaCatalog";

const states = [
  "to-read",
  "up-next",
  "reading",
  "caught-up",
  "paused",
  "read",
  "did-not-finish",
] as const;
const statusKeys: Record<string, MessageKey> = {
  "to-read": "status.to-read",
  "up-next": "status.up-next",
  reading: "status.reading",
  "caught-up": "status.caught-up",
  paused: "status.paused",
  read: "status.completed",
  "did-not-finish": "status.did-not-finish",
};
const whole = (value: string) =>
  /^\d+$/.test(value) && Number(value) <= 1_000_000;
const split = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

function ProgressFields({
  chapter,
  volumes,
  setChapter,
  setVolumes,
}: {
  chapter: string;
  volumes: string;
  setChapter: (value: string) => void;
  setVolumes: (value: string) => void;
}) {
  const { t } = useInterfaceLocale();
  return (
    <>
      <label>
        {t("manga.chapter")}
        <input
          type="number"
          min="0"
          max="1000000"
          step="1"
          required
          value={chapter}
          onChange={(e) => setChapter(e.target.value)}
        />
      </label>
      <label>
        {t("manga.volumes")}
        <input
          type="number"
          min="0"
          max="1000000"
          step="1"
          value={volumes}
          onChange={(e) => setVolumes(e.target.value)}
        />
      </label>
    </>
  );
}

function MangaEditor({
  entry,
  busy,
  onDirty,
  onSave,
  onCancel,
}: {
  entry: Entry;
  busy: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (entry: Entry) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useInterfaceLocale();
  const [draft, setDraft] = useState(entry);
  const [chapter, setChapter] = useState(String(entry.chapter));
  const [volumes, setVolumes] = useState(
    entry.volumesRead == null ? "" : String(entry.volumesRead),
  );
  const [invalid, setInvalid] = useState(false);
  function change<K extends keyof Entry>(key: K, value: Entry[K]) {
    onDirty(true);
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!whole(chapter) || (volumes !== "" && !whole(volumes))) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void onSave({
      ...draft,
      chapter: Number(chapter),
      volumesRead: volumes === "" ? null : Number(volumes),
    });
  }
  return (
    <form className="portal-card manga-form" onSubmit={submit}>
      <h2>{t(entry.id ? "manga.edit" : "manga.add")}</h2>
      <fieldset disabled={busy}>
        <label>
          {t("books.column.title")}
          <input
            autoFocus
            required
            value={draft.title}
            onChange={(e) => change("title", e.target.value)}
          />
        </label>
        <label>
          {t("books.column.authors")}
          <textarea
            rows={2}
            defaultValue={entry.authors?.join("\n")}
            onChange={(e) => change("authors", split(e.target.value))}
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.art")}
          <textarea
            rows={2}
            defaultValue={entry.artists?.join("\n")}
            onChange={(e) => change("artists", split(e.target.value))}
          />
        </label>
        <label>
          {t("ui.books.bookeditor.status")}
          <select
            value={draft.status}
            onChange={(e) => change("status", e.target.value)}
          >
            {states.map((status) => (
              <option key={status} value={status}>
                {t(statusKeys[status])}
              </option>
            ))}
          </select>
        </label>
        <ProgressFields
          chapter={chapter}
          volumes={volumes}
          setChapter={(value) => {
            onDirty(true);
            setChapter(value);
          }}
          setVolumes={(value) => {
            onDirty(true);
            setVolumes(value);
          }}
        />
        <label>
          {t("ui.manhwa.manhwaworkspace.start-date")}
          <input
            type="date"
            value={draft.startedOn}
            onChange={(e) => change("startedOn", e.target.value)}
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.finish-date")}
          <input
            type="date"
            value={draft.finishedOn}
            onChange={(e) => change("finishedOn", e.target.value)}
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.genres")}
          <textarea
            rows={2}
            defaultValue={entry.classification.genres?.join("\n")}
            onChange={(e) =>
              change("classification", {
                ...draft.classification,
                genres: split(e.target.value),
              })
            }
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.tags")}
          <textarea
            rows={2}
            defaultValue={entry.classification.tags?.join("\n")}
            onChange={(e) =>
              change("classification", {
                ...draft.classification,
                tags: split(e.target.value),
              })
            }
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.personal-rating")}
          <input
            type="number"
            min="1"
            max="10"
            step="0.25"
            value={draft.rating ?? ""}
            onChange={(e) =>
              change(
                "rating",
                e.target.value === "" ? null : Number(e.target.value),
              )
            }
          />
        </label>
        <div className="manga-options">
          <label>
            <input
              type="checkbox"
              checked={draft.favorite}
              onChange={(e) => change("favorite", e.target.checked)}
            />
            {t("ui.books.bookdetails.favorite")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.owned}
              onChange={(e) => change("owned", e.target.checked)}
            />
            {t("ui.books.bookdetails.owned")}
          </label>
        </div>
        <label className="manga-wide">
          {t("ui.manhwa.manhwaworkspace.notes")}
          <textarea
            rows={4}
            value={draft.notes}
            onChange={(e) => change("notes", e.target.value)}
          />
        </label>
      </fieldset>
      {invalid && <p role="alert">{t("manga.invalidProgress")}</p>}
      <div className="manga-actions">
        <button type="submit" className="primary" disabled={busy}>
          {t("manga.save")}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          {t("storygraph.cancelPreview")}
        </button>
      </div>
    </form>
  );
}

function MangaDetails({
  entry,
  busy,
  onProgress,
  onStatus,
  onRating,
  onDirty,
  onEdit,
  onDelete,
}: {
  entry: Entry;
  busy: boolean;
  onProgress: (chapter: number, volumes: number | null) => Promise<boolean>;
  onStatus: (status: string) => Promise<boolean>;
  onRating: (rating: number | null) => Promise<boolean>;
  onDirty: (dirty: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { language, t } = useInterfaceLocale();
  const [chapter, setChapter] = useState(String(entry.chapter));
  const [volumes, setVolumes] = useState(
    entry.volumesRead == null ? "" : String(entry.volumesRead),
  );
  const [invalid, setInvalid] = useState(false);
  const progressDirty =
    chapter !== String(entry.chapter) ||
    volumes !== (entry.volumesRead == null ? "" : String(entry.volumesRead));
  const date = (value: string) =>
    value
      ? new Intl.DateTimeFormat(language, {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(new Date(`${value}T00:00:00Z`))
      : t("common.notRecorded");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !progressDirty) return;
    if (!whole(chapter) || (volumes !== "" && !whole(volumes))) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void onProgress(Number(chapter), volumes === "" ? null : Number(volumes));
  }
  return (
    <article className="portal-card manga-detail">
      <div className="manga-heading">
        <div className="manga-mark" aria-hidden="true">
          <Icon name="manga" size={34} />
        </div>
        <div>
          <h2>{entry.title}</h2>
          <p>
            {[...(entry.authors ?? []), ...(entry.artists ?? [])].join(" · ")}
          </p>
          <div className="manga-actions">
            {entry.favorite && (
              <span>★ {t("ui.books.bookdetails.favorite")}</span>
            )}
            {entry.owned && <span>{t("ui.books.bookdetails.owned")}</span>}
          </div>
        </div>
      </div>
      <div className="manga-actions">
        <label>
          {t("ui.books.bookeditor.status")}{" "}
          <select
            value={entry.status}
            disabled={busy}
            onChange={(e) => void onStatus(e.target.value)}
          >
            {states.map((status) => (
              <option key={status} value={status}>
                {t(statusKeys[status])}
              </option>
            ))}
          </select>
        </label>
        <RatingEditor
          value={entry.rating}
          busy={busy}
          label={t("ui.manhwa.manhwaworkspace.personal-rating")}
          onSave={(_, rating) => onRating(rating)}
        />
      </div>
      <form onSubmit={submit}>
        <fieldset className="manga-progress" disabled={busy}>
          <legend>{t("manga.progress")}</legend>
          <ProgressFields
            chapter={chapter}
            volumes={volumes}
            setChapter={(value) => {
              setChapter(value);
              onDirty(
                value !== String(entry.chapter) ||
                  volumes !==
                    (entry.volumesRead == null
                      ? ""
                      : String(entry.volumesRead)),
              );
            }}
            setVolumes={(value) => {
              setVolumes(value);
              onDirty(
                chapter !== String(entry.chapter) ||
                  value !==
                    (entry.volumesRead == null
                      ? ""
                      : String(entry.volumesRead)),
              );
            }}
          />
          <button className="secondary" type="submit" disabled={!progressDirty}>
            {t("manga.saveProgress")}
          </button>
        </fieldset>
        {invalid && <p role="alert">{t("manga.invalidProgress")}</p>}
      </form>
      <dl className="manga-dates">
        <div>
          <dt>{t("ui.manhwa.manhwaworkspace.start-date")}</dt>
          <dd>{date(entry.startedOn)}</dd>
        </div>
        <div>
          <dt>{t("ui.manhwa.manhwaworkspace.finish-date")}</dt>
          <dd>{date(entry.finishedOn)}</dd>
        </div>
      </dl>
      <div className="manga-actions">
        {[
          ...new Set([
            ...(entry.classification.genres ?? []),
            ...(entry.classification.tags ?? []),
          ]),
        ].map((term) => (
          <span className="classification-chip" key={term}>
            {term}
          </span>
        ))}
      </div>
      {entry.notes && (
        <section>
          <h3>{t("ui.manhwa.manhwaworkspace.notes")}</h3>
          <p className="manga-notes">{entry.notes}</p>
        </section>
      )}
      <div className="manga-actions">
        <button className="secondary" disabled={busy} onClick={onEdit}>
          {t("manga.edit")}
        </button>
        <button
          className="quiet danger-text"
          disabled={busy}
          onClick={onDelete}
        >
          {t("manga.delete")}
        </button>
      </div>
    </article>
  );
}

export default function MangaWorkspace({
  localOnly = false,
  canLeave,
  onDirty,
  onBusy,
}: {
  localOnly?: boolean;
  canLeave: () => boolean;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t, language } = useInterfaceLocale();
  const displayBackend = useBackendText();
  const [items, setItems] = useState<Entry[]>([]);
  const [view, setView] = useState<"portal" | "list" | "detail" | "edit">(
    "portal",
  );
  const [returnView, setReturnView] = useState<"portal" | "list">("portal");
  const [selected, setSelected] = useState<Entry>();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const showingCatalog = catalogOpen && !localOnly;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [owned, setOwned] = useState("");
  const [favorite, setFavorite] = useState(false);
  const [genre, setGenre] = useState("");
  const [tag, setTag] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<MessageKey>();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    setError("");
    void Manga.List()
      .then((result) => {
        if (active) setItems(result ?? []);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(errorMessage(err));
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const matches = items.filter(
    (entry) =>
      (!status || entry.status === status) &&
      (!owned || entry.owned === (owned === "yes")) &&
      (!favorite || entry.favorite) &&
      (!genre || entry.classification.genres?.includes(genre)) &&
      (!tag || entry.classification.tags?.includes(tag)) &&
      [entry.title, ...(entry.authors ?? []), ...(entry.artists ?? [])].some(
        (value) =>
          value
            .toLocaleLowerCase(language)
            .includes(query.trim().toLocaleLowerCase(language)),
      ),
  );
  const table = useManhwaSort(matches, [
    [t("books.column.title"), (e) => e.title],
    [t("books.column.authors"), (e) => e.authors?.join(", ")],
    [t("ui.books.bookeditor.status"), (e) => t(statusKeys[e.status])],
    [t("manga.chapter"), (e) => e.chapter],
    [t("manga.volumes"), (e) => e.volumesRead],
    [t("books.column.rating"), (e) => e.rating],
  ]);
  const terms = (kind: "genres" | "tags") =>
    [...new Set(items.flatMap((e) => e.classification[kind] ?? []))].sort(
      (a, b) => a.localeCompare(b, language),
    );

  function leave(next: () => void) {
    if (busy || !canLeave()) return;
    onDirty(false);
    setError("");
    setNotice(undefined);
    next();
  }
  function browse(value: string) {
    setStatus(value);
    setQuery("");
    setOwned("");
    setFavorite(false);
    setGenre("");
    setTag("");
    setView("list");
  }
  function open(entry: Entry) {
    setReturnView(view === "list" ? "list" : "portal");
    setSelected(entry);
    setView("detail");
    setError("");
    setNotice(undefined);
  }
  async function action<T>(
    work: () => PromiseLike<T>,
    success: (value: T) => void,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    onBusy(true);
    setError("");
    setNotice(undefined);
    try {
      success(await work());
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function remember(entry: Entry) {
    setItems((previous) =>
      previous.some((e) => e.id === entry.id)
        ? previous.map((e) => (e.id === entry.id ? entry : e))
        : [...previous, entry],
    );
    setSelected(entry);
  }
  const shelf = (label: string, entries: Entry[]) =>
    entries.length > 0 && (
      <section
        className="portal-card manga-shelf"
        key={label}
        aria-label={label}
      >
        <h2>{label}</h2>
        <ul>
          {entries.slice(0, 5).map((entry) => (
            <li key={entry.id}>
              <button className="quiet" onClick={() => open(entry)}>
                <strong>{entry.title}</strong>
                <small>
                  {t("manga.chapter")}: {entry.chapter}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <section className="manga-workspace" aria-label={t("manga.library")}>
      <header className="manga-heading">
        <h1>{t("manga.library")}</h1>
        {!showingCatalog && (view === "portal" || view === "list") && (
          <button
            className="primary"
            disabled={busy || loading || loadFailed}
            onClick={() =>
              leave(() => {
                setReturnView(view);
                setSelected(undefined);
                setView("edit");
              })
            }
          >
            {t("manga.add")}
          </button>
        )}
      </header>
      {error && (
        <p className="error-banner" role="alert">
          {displayBackend(error)}
        </p>
      )}
      {notice && <p role="status">{t(notice)}</p>}
      {loading && <p role="status">{t("manga.loading")}</p>}
      {loadFailed && (
        <button
          className="secondary"
          onClick={() => setReload((value) => value + 1)}
        >
          {t("language.retry")}
        </button>
      )}
      {!loading &&
        !loadFailed &&
        !localOnly &&
        !catalogOpen &&
        (view === "portal" || view === "list") && (
          <div className="manga-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                leave(() => {
                  setReturnView(view);
                  setSelected(undefined);
                  setCatalogOpen(true);
                })
              }
            >
              {t("manga.searchCatalog")}
            </button>
          </div>
        )}
      {!localOnly && catalogOpen && (
        <MangaCatalog
          query={view === "detail" ? (selected?.title ?? "") : query}
          linking={view === "detail"}
          busy={busy}
          run={action}
          onClose={() => setCatalogOpen(false)}
          onConfirm={(token) =>
            void action(
              () =>
                Manga.ConfirmCatalog(
                  token,
                  view === "detail" ? (selected?.id ?? "") : "",
                ),
              (entry) => {
                remember(entry);
                setCatalogOpen(false);
                setView("detail");
                setNotice("manga.saved");
              },
            )
          }
        />
      )}
      {!showingCatalog &&
        !loading &&
        !loadFailed &&
        (view === "portal" || view === "list") && (
          <label className="manga-search">
            {t("manga.search")}
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (view === "portal") setView("list");
              }}
            />
          </label>
        )}
      {!showingCatalog && !loading && !loadFailed && view === "portal" && (
        <div className="manga-portal" aria-label={t("manga.overview")}>
          <section className="portal-card manga-summary">
            <h2>
              {t("ui.app.library-2")} ·{" "}
              {new Intl.NumberFormat(language).format(items.length)}
            </h2>
            <nav
              className="manga-actions"
              aria-label={t("ui.books.bookeditor.status")}
            >
              {states.map((value) => (
                <button
                  key={value}
                  className="secondary"
                  onClick={() => browse(value)}
                >
                  {t(statusKeys[value])}{" "}
                  {items.filter((entry) => entry.status === value).length}
                </button>
              ))}
            </nav>
            <button className="secondary" onClick={() => browse("")}>
              {t("manga.browse")}
            </button>
          </section>
          {!items.length && <p className="empty-state">{t("manga.empty")}</p>}
          {shelf(
            t("status.reading"),
            items.filter((e) => e.status === "reading"),
          )}
          {shelf(
            t("status.caught-up"),
            items.filter((e) => e.status === "caught-up"),
          )}
          {shelf(
            t("manga.allFavorites"),
            items.filter((e) => e.favorite),
          )}
        </div>
      )}
      {!showingCatalog && view === "list" && (
        <>
          <button
            className="quiet back-link"
            onClick={() =>
              leave(() => {
                browse("");
                setView("portal");
              })
            }
          >
            {t("ui.manhwa.manhwaworkspace.back-to-overview")}
          </button>
          <fieldset className="manga-filters">
            <label>
              {t("ui.books.bookeditor.status")}
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">{t("ui.manhwa.manhwaworkspace.all")}</option>
                {states.map((value) => (
                  <option key={value} value={value}>
                    {t(statusKeys[value])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("manga.ownership")}
              <select value={owned} onChange={(e) => setOwned(e.target.value)}>
                <option value="">{t("ui.manhwa.manhwaworkspace.all")}</option>
                <option value="yes">{t("ui.books.bookdetails.owned")}</option>
                <option value="no">{t("manga.notOwned")}</option>
              </select>
            </label>
            {(["genres", "tags"] as const).map((kind) => (
              <label key={kind}>
                {t(
                  kind === "genres"
                    ? "ui.manhwa.manhwaworkspace.genres"
                    : "ui.manhwa.manhwaworkspace.tags",
                )}
                <select
                  value={kind === "genres" ? genre : tag}
                  onChange={(e) =>
                    (kind === "genres" ? setGenre : setTag)(e.target.value)
                  }
                >
                  <option value="">{t("ui.manhwa.manhwaworkspace.all")}</option>
                  {terms(kind).map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            ))}
            <label className="manga-check">
              <input
                type="checkbox"
                checked={favorite}
                onChange={(e) => setFavorite(e.target.checked)}
              />
              {t("manga.favorites")}
            </label>
          </fieldset>
          {table.rows.length ? (
            <div className="manga-table-scroll">
              <table
                className="novel-list-table manhwa-table"
                aria-label={t("manga.list")}
              >
                {table.headers}
                <tbody>
                  {table.rows.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <button
                          className="quiet manhwa-title-link"
                          onClick={() => open(e)}
                        >
                          {e.title}
                        </button>
                      </td>
                      <td>{e.authors?.join(", ") || "—"}</td>
                      <td>{t(statusKeys[e.status])}</td>
                      <td>{e.chapter}</td>
                      <td>{e.volumesRead ?? "—"}</td>
                      <td>{ratingLabel(e.rating, language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-state">{t("manga.noResults")}</p>
          )}
        </>
      )}
      {view === "edit" && (
        <MangaEditor
          entry={selected ?? new Entry({ status: "to-read" })}
          busy={busy}
          onDirty={onDirty}
          onCancel={() =>
            leave(() => setView(selected ? "detail" : returnView))
          }
          onSave={(entry) =>
            action(
              () => Manga.Save(entry),
              (value) => {
                remember(value);
                onDirty(false);
                setView("detail");
                setNotice("manga.saved");
              },
            )
          }
        />
      )}
      {!showingCatalog && view === "detail" && selected && (
        <>
          <button
            className="quiet back-link"
            disabled={busy}
            onClick={() => leave(() => setView(returnView))}
          >
            {t(
              returnView === "list"
                ? "ui.manhwa.manhwaworkspace.back-to-list"
                : "ui.manhwa.manhwaworkspace.back-to-overview",
            )}
          </button>
          <MangaDetails
            key={`${selected.id}:${selected.chapter}:${selected.volumesRead}`}
            entry={selected}
            busy={busy}
            onDirty={onDirty}
            onProgress={(chapter, volumes) =>
              action(
                () => Manga.SetProgress(selected.id, chapter, volumes),
                (entry) => {
                  remember(entry);
                  onDirty(false);
                  setNotice("manga.progressSaved");
                },
              )
            }
            onStatus={(value) =>
              action(() => Manga.SetStatus(selected.id, value), remember)
            }
            onRating={(rating) =>
              action(() => Manga.Save({ ...selected, rating }), remember)
            }
            onEdit={() => leave(() => setView("edit"))}
            onDelete={() => {
              if (
                !busy &&
                window.confirm(t("manga.deleteConfirm", selected.title))
              )
                void action(
                  () => Manga.Delete(selected.id),
                  () => {
                    setItems((previous) =>
                      previous.filter((e) => e.id !== selected.id),
                    );
                    setSelected(undefined);
                    onDirty(false);
                    setView(returnView);
                  },
                );
            }}
          />
          {selected.catalog && (
            <section className="portal-card manga-catalog">
              <h2>{t("manga.catalog")}</h2>
              <CatalogDetails snapshot={selected.catalog} />
              {!localOnly && (
                <button
                  className="secondary"
                  disabled={busy || catalogOpen}
                  onClick={() =>
                    void action(
                      () => Manga.RefreshCatalog(selected.id),
                      (entry) => {
                        remember(entry);
                        setNotice("manga.catalogRefreshed");
                      },
                    )
                  }
                >
                  {t("manga.refreshCatalog")}
                </button>
              )}
            </section>
          )}
          {!selected.catalog && !localOnly && !catalogOpen && (
            <div className="manga-actions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => leave(() => setCatalogOpen(true))}
              >
                {t("manga.linkCatalog")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

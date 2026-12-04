import { useEffect, useRef, useState, type FormEvent } from "react";
import * as Manga from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manga";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import { errorMessage } from "../books/presentation";
import RatingEditor, { ratingLabel } from "../books/RatingEditor";
import { useInterfaceLocale, type MessageKey } from "../i18n/LanguageProvider";
import { useBackendText } from "../i18n/useBackendText";
import { useManhwaSort } from "../manhwa/ManhwaSort";
import "./manga.css";
import {
  CatalogDetails,
  MangaCommunityRating,
  MangaCover,
  MangaTerms,
} from "./MangaCatalog";
import { CatalogSearch } from "../manhwa/ManhwaCatalog";
import { ManhwaPortal, manhwaStatuses } from "../manhwa/ManhwaPortal";
import type { MangaCatalogPreview } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import type { Candidate } from "../../bindings/github.com/Santiparra/Trove/internal/manga/models";
import "../manhwa/manhwa.css";
import ProfileTabs from "../components/ProfileTabs";
import SuccessToast from "../components/SuccessToast";
import DescriptionText from "../components/DescriptionText";
import { Cover, publication, publicationKey } from "../manhwa/ManhwaPortal";
import ClassificationFilters, {
  emptyTerms,
  type TermFilters,
} from "../catalog/ClassificationFilters";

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
      <label className="manhwa-field">
        <span>{t("manga.chapter")}</span>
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
      <label className="manhwa-field">
        <span>{t("manga.volumes")}</span>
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
  const [coverError, setCoverError] = useState(false);
  const [readingCover, setReadingCover] = useState(false);
  function change<K extends keyof Entry>(key: K, value: Entry[K]) {
    onDirty(true);
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || readingCover) return;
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
      <fieldset disabled={busy || readingCover}>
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
          {t("ui.manhwa.manhwaworkspace.alternate-titles")}
          <textarea
            rows={2}
            defaultValue={entry.alternativeTitles?.join("\n")}
            onChange={(e) => change("alternativeTitles", split(e.target.value))}
          />
        </label>
        <label>
          {t("ui.manhwa.manhwaworkspace.publication")}
          <select
            value={draft.publicationStatus ?? ""}
            onChange={(e) => change("publicationStatus", e.target.value)}
          >
            <option value="">{t("common.notRecorded")}</option>
            {Object.entries(publication).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="manga-wide">
          {t("manga.synopsis")}
          <textarea
            rows={4}
            value={draft.synopsis ?? ""}
            onChange={(e) => change("synopsis", e.target.value)}
          />
        </label>
        <label>
          {t("manga.localCover")}
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (!file) return;
              setCoverError(false);
              if (
                !["image/png", "image/jpeg"].includes(file.type) ||
                file.size > 1024 * 1024
              ) {
                setCoverError(true);
                return;
              }
              setReadingCover(true);
              onDirty(true);
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === "string")
                  change("cover", reader.result);
              };
              reader.onerror = () => setCoverError(true);
              reader.onloadend = () => setReadingCover(false);
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {draft.cover && (
          <div className="manhwa-cover-edit">
            <Cover entry={draft} />
            <button
              type="button"
              className="secondary"
              onClick={() => change("cover", "")}
            >
              {t("manga.removeCover")}
            </button>
          </div>
        )}
        {coverError && <p role="alert">{t("manga.invalidCover")}</p>}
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
        <button
          type="submit"
          className="primary"
          disabled={busy || readingCover}
        >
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

function mangaTerms(entry: Entry, kind: "genres" | "tags") {
  return [
    ...new Map(
      [
        ...(entry.catalog?.classification?.[kind] ?? []),
        ...(entry.classification[kind] ?? []),
      ].map((term) => [term.trim().toLowerCase(), term]),
    ).values(),
  ];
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
  catalogActions,
  onFlags,
  onNotes,
}: {
  entry: Entry;
  busy: boolean;
  onProgress: (chapter: number, volumes: number | null) => Promise<boolean>;
  onStatus: (status: string) => Promise<boolean>;
  onRating: (rating: number | null) => Promise<boolean>;
  onDirty: (dirty: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  catalogActions?: React.ReactNode;
  onFlags: (flags: Partial<Pick<Entry, "favorite" | "owned">>) => void;
  onNotes: (notes: string) => Promise<boolean>;
}) {
  const { language, t } = useInterfaceLocale();
  const [chapter, setChapter] = useState(String(entry.chapter));
  const [volumes, setVolumes] = useState(
    entry.volumesRead == null ? "" : String(entry.volumesRead),
  );
  const [invalid, setInvalid] = useState(false);
  const [notes, setNotes] = useState(entry.notes);
  const notesDirty = notes !== entry.notes;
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
  function saveProgress() {
    if (busy || notesDirty || !progressDirty) return;
    if (!whole(chapter) || (volumes !== "" && !whole(volumes))) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void onProgress(
      Number(chapter),
      volumes === "" ? null : Number(volumes),
    ).then((ok) => {
      if (ok) onDirty(notesDirty);
    });
  }
  return (
    <article className="manhwa-profile">
      <Cover entry={entry} />
      <section className="portal-card manhwa-summary">
        <div className="card-heading manga-profile-heading">
          <div>
            <h1>{entry.catalog?.englishTitle || entry.title}</h1>
            {entry.catalog?.englishTitle &&
              entry.catalog.englishTitle !== entry.title && (
                <p className="card-footnote">{entry.title}</p>
              )}
          </div>
          <MangaCommunityRating snapshot={entry.catalog} />
        </div>
        <ProfileTabs
          tabs={[
            {
              label: t("ui.books.bookprofile.overview"),
              content: (
                <>
                  <p>
                    {[
                      ...(entry.authors?.length
                        ? entry.authors
                        : (entry.catalog?.authors ?? [])),
                      ...(entry.artists?.length
                        ? entry.artists
                        : (entry.catalog?.artists ?? [])),
                    ].join(" · ")}
                  </p>
                  <MangaTerms
                    genres={mangaTerms(entry, "genres")}
                    tags={mangaTerms(entry, "tags")}
                  />
                  {!!entry.alternativeTitles?.length && (
                    <p>{entry.alternativeTitles.join(" · ")}</p>
                  )}
                  {entry.catalog && (
                    <CatalogDetails
                      snapshot={entry.catalog}
                      synopsis={entry.synopsis}
                      publicationStatus={entry.publicationStatus}
                    />
                  )}
                  {!entry.catalog && entry.publicationStatus && (
                    <p>
                      {t(
                        publicationKey(entry.publicationStatus) ??
                          "common.notRecorded",
                      )}
                    </p>
                  )}
                  {!entry.catalog && entry.synopsis && (
                    <DescriptionText
                      text={entry.synopsis}
                      showSourceActions={false}
                    />
                  )}
                </>
              ),
            },
            {
              label: t("ui.manhwa.manhwaworkspace.notes"),
              content: (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!busy && notesDirty && !progressDirty)
                      void onNotes(notes).then((ok) => {
                        if (ok) onDirty(false);
                      });
                  }}
                >
                  <label>
                    {t("ui.manhwa.manhwaworkspace.notes")}
                    <textarea
                      rows={4}
                      disabled={busy}
                      value={notes}
                      onChange={(event) => {
                        setNotes(event.target.value);
                        onDirty(
                          progressDirty || event.target.value !== entry.notes,
                        );
                      }}
                    />
                  </label>
                  <button
                    type="submit"
                    className="secondary"
                    disabled={busy || !notesDirty || progressDirty}
                  >
                    {t("ui.manhwa.manhwaworkspace.save-notes")}
                  </button>
                </form>
              ),
            },
            {
              label: t("ui.books.bookprofile.catalog-and-sources"),
              content: (
                <>
                  {entry.catalog ? (
                    <CatalogDetails snapshot={entry.catalog} source />
                  ) : null}
                  {catalogActions}
                </>
              ),
            },
          ]}
        />
      </section>
      <section
        className="portal-card manhwa-tracking"
        aria-label={t("ui.manhwa.manhwaworkspace.tracking")}
      >
        <h2>{t("ui.manhwa.manhwaworkspace.tracking")}</h2>
        <fieldset disabled={busy}>
          <label className="manhwa-field">
            <span>{t("ui.manhwa.manhwaworkspace.reading-status")}</span>
            <select
              value={entry.status}
              disabled={progressDirty || notesDirty}
              onChange={(e) => void onStatus(e.target.value)}
            >
              {states.map((status) => (
                <option key={status} value={status}>
                  {t(statusKeys[status])}
                </option>
              ))}
            </select>
          </label>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveProgress();
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                saveProgress();
            }}
          >
            <fieldset className="manga-progress" disabled={notesDirty}>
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
            </fieldset>
            {invalid && <p role="alert">{t("manga.invalidProgress")}</p>}
          </form>
          <RatingEditor
            value={entry.rating}
            busy={busy || progressDirty || notesDirty}
            onSave={(_, rating) => onRating(rating)}
          />
          <button
            type="button"
            className="secondary"
            disabled={progressDirty || notesDirty}
            aria-pressed={entry.favorite}
            onClick={() => onFlags({ favorite: !entry.favorite })}
          >
            {t("ui.manhwa.manhwaworkspace.favorite")}
          </button>
          <label className="manhwa-check">
            <input
              type="checkbox"
              checked={entry.owned}
              disabled={progressDirty || notesDirty}
              onChange={(event) => onFlags({ owned: event.target.checked })}
            />{" "}
            {t("ui.manhwa.manhwaworkspace.owned")}
          </label>
          <dl className="profile-facts">
            <dt>{t("ui.manhwa.manhwaworkspace.started")}</dt>
            <dd>{date(entry.startedOn)}</dd>
            <dt>{t("ui.manhwa.manhwaworkspace.finished")}</dt>
            <dd>{date(entry.finishedOn)}</dd>
          </dl>
          <button type="button" className="secondary" onClick={onEdit}>
            {t("ui.manhwa.manhwaworkspace.edit-details")}
          </button>
          <button
            className="quiet danger-text"
            type="button"
            onClick={onDelete}
          >
            {t("manga.delete")}
          </button>
        </fieldset>
      </section>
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
  const [preview, setPreview] = useState<MangaCatalogPreview>();
  const showingCatalog = !!preview;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [owned, setOwned] = useState("");
  const [favorite, setFavorite] = useState(false);
  const [filters, setFilters] = useState<TermFilters>(emptyTerms);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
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
      (["genres", "tags"] as const).every(
        (kind) =>
          !filters[kind].length ||
          mangaTerms(entry, kind).some((term) =>
            filters[kind].some(
              (selected) => selected.toLowerCase() === term.toLowerCase(),
            ),
          ),
      ) &&
      [
        entry.title,
        entry.catalog?.title ?? "",
        ...(entry.alternativeTitles ?? []),
        ...(entry.authors ?? []),
        ...(entry.artists ?? []),
        ...(entry.catalog?.alternativeTitles ?? []),
        ...(entry.catalog?.authors ?? []),
        ...(entry.catalog?.artists ?? []),
      ].some((value) =>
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
    [...new Set(items.flatMap((e) => mangaTerms(e, kind)))].sort((a, b) =>
      a.localeCompare(b, language),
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
    setFilters(emptyTerms);
    setView("list");
  }
  function open(entry: Entry) {
    setCatalogOpen(false);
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
    if (actionPending.current) return false;
    actionPending.current = true;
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
      actionPending.current = false;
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
  function showCandidate(candidate: Candidate) {
    void action(() => Manga.PreviewCatalog(candidate), setPreview);
  }
  const addButton = (
    <button
      className="primary"
      disabled={busy || loading || loadFailed}
      onClick={() =>
        leave(() => {
          setReturnView(view === "list" ? "list" : "portal");
          setSelected(undefined);
          setView("edit");
        })
      }
    >
      {t("manga.add")}
    </button>
  );
  const search = (
    <CatalogSearch
      manga
      items={items}
      searchCatalog={Manga.SearchCatalog}
      localOnly={localOnly}
      busy={busy}
      initialQuery={query}
      onQueryChange={view === "list" ? setQuery : undefined}
      onLocal={open}
      onPreview={showCandidate}
      onAll={(value) => {
        setQuery(value);
        setView("list");
      }}
    />
  );

  return (
    <section
      className="manga-workspace manhwa-workspace"
      aria-label={t("manga.library")}
    >
      {!showingCatalog && view === "portal" && (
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
      )}
      {error ? (
        <SuccessToast
          key={`error:${error}`}
          message={displayBackend(error)}
          onDismiss={() => setError("")}
          tone="error"
        />
      ) : (
        notice && (
          <SuccessToast
            key={notice}
            message={t(notice)}
            onDismiss={() => setNotice(undefined)}
          />
        )
      )}
      {loading && <p role="status">{t("manga.loading")}</p>}
      {loadFailed && (
        <button
          className="secondary"
          onClick={() => setReload((value) => value + 1)}
        >
          {t("language.retry")}
        </button>
      )}
      {preview && (
        <>
          <button
            className="quiet back-link"
            disabled={busy}
            onClick={() => setPreview(undefined)}
          >
            {t("ui.manhwa.manhwaworkspace.back")}
          </button>
          <div className="manhwa-profile">
            <MangaCover
              title={preview.snapshot.title}
              url={preview.snapshot.coverURL}
            />
            <section
              className="portal-card manhwa-summary"
              aria-label={t("manga.catalog")}
            >
              <div className="card-heading manga-profile-heading">
                <div>
                  <h1>
                    {preview.snapshot.englishTitle || preview.snapshot.title}
                  </h1>
                  {preview.snapshot.englishTitle &&
                    preview.snapshot.englishTitle !==
                      preview.snapshot.title && (
                      <p className="card-footnote">{preview.snapshot.title}</p>
                    )}
                </div>
                <MangaCommunityRating snapshot={preview.snapshot} />
              </div>
              <ProfileTabs
                tabs={[
                  {
                    label: t("ui.books.bookprofile.overview"),
                    content: (
                      <>
                        <p>
                          {[
                            ...(preview.snapshot.authors ?? []),
                            ...(preview.snapshot.artists ?? []),
                          ].join(" · ")}
                        </p>
                        <MangaTerms
                          genres={preview.snapshot.classification?.genres}
                          tags={preview.snapshot.classification?.tags}
                        />
                        <CatalogDetails snapshot={preview.snapshot} />
                      </>
                    ),
                  },
                  {
                    label: t("ui.books.bookprofile.catalog-and-sources"),
                    content: (
                      <CatalogDetails snapshot={preview.snapshot} source />
                    ),
                  },
                ]}
              />
            </section>
            <section className="portal-card manhwa-tracking">
              <button
                className="primary"
                disabled={busy || localOnly}
                onClick={() =>
                  void action(
                    () =>
                      Manga.ConfirmCatalog(
                        preview.token,
                        view === "detail" ? (selected?.id ?? "") : "",
                      ),
                    (entry) => {
                      if (view === "portal" || view === "list")
                        setReturnView(view);
                      remember(entry);
                      setCatalogOpen(false);
                      setPreview(undefined);
                      setView("detail");
                      setNotice("manga.saved");
                    },
                  )
                }
              >
                {t(view === "detail" ? "manga.linkCatalog" : "manga.add")}
              </button>
            </section>
          </div>
        </>
      )}
      {!showingCatalog &&
        !loading &&
        !loadFailed &&
        view === "portal" &&
        search}
      {!showingCatalog && !loading && !loadFailed && view === "portal" && (
        <ManhwaPortal manga entries={items} open={open} browse={browse} />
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
          <nav
            className="status-tabs"
            aria-label={t("ui.books.bookeditor.status")}
          >
            {[
              "",
              ...manhwaStatuses(
                items.some((item) => item.status === "up-next"),
                language,
              ).map(([value]) => value),
            ].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={status === value}
                onClick={() => setStatus(value)}
              >
                {t(value ? statusKeys[value] : "ui.manhwa.manhwaworkspace.all")}
              </button>
            ))}
          </nav>
          <div className="manga-list-toolbar reading-list-toolbar">
            {search}
            <ClassificationFilters
              busy={busy}
              value={filters}
              onChange={setFilters}
              available={{ genres: terms("genres"), tags: terms("tags") }}
              scopeLabel={t("manga.list")}
              hasExtraFilters={!!owned || favorite}
              onClear={() => {
                setFilters(emptyTerms);
                setOwned("");
                setFavorite(false);
              }}
              extraOptions={
                <fieldset className="manga-filters">
                  <label>
                    {t("manga.ownership")}
                    <select
                      value={owned}
                      onChange={(e) => setOwned(e.target.value)}
                    >
                      <option value="">
                        {t("ui.manhwa.manhwaworkspace.all")}
                      </option>
                      <option value="yes">
                        {t("ui.books.bookdetails.owned")}
                      </option>
                      <option value="no">{t("manga.notOwned")}</option>
                    </select>
                  </label>
                  <label className="manga-check">
                    <input
                      type="checkbox"
                      checked={favorite}
                      onChange={(e) => setFavorite(e.target.checked)}
                    />
                    {t("manga.favorites")}
                  </label>
                </fieldset>
              }
            />
            {addButton}
          </div>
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
                          <span
                            className="manhwa-table-cover"
                            aria-hidden="true"
                          >
                            <MangaCover
                              title={e.title}
                              url={e.catalog?.coverURL}
                            />
                          </span>
                          <strong>{e.title}</strong>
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
          {!localOnly && catalogOpen && (
            <CatalogSearch
              manga
              entry={selected}
              busy={busy}
              searchCatalog={Manga.SearchCatalog}
              onPreview={showCandidate}
            />
          )}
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
            onFlags={(flags) =>
              void action(() => Manga.Save({ ...selected, ...flags }), remember)
            }
            onNotes={(notes) =>
              action(() => Manga.Save({ ...selected, notes }), remember)
            }
            catalogActions={
              !localOnly &&
              (selected.catalog ? (
                <button
                  className="secondary"
                  disabled={busy}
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
              ) : (
                !catalogOpen && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => leave(() => setCatalogOpen(true))}
                  >
                    {t("manga.linkCatalog")}
                  </button>
                )
              ))
            }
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
        </>
      )}
    </section>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clipboard } from "@wailsio/runtime";
import * as Manhwa from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import DescriptionText from "../components/DescriptionText";
import ManhwaProgress from "./ManhwaProgress";
import { useManhwaSort } from "./ManhwaSort";
import ProfileTabs from "../components/ProfileTabs";
import {
  Snapshot,
  type Candidate,
} from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import {
  Cover,
  ManhwaPortal,
  ReadingChoices,
  ReleaseBadge,
  hasNewChapter as newChapter,
  entryTerms,
} from "./ManhwaPortal";
import { emptyTerms, type TermFilters } from "../catalog/ClassificationFilters";
import { CatalogSearch, CatalogSources } from "./ManhwaCatalog";
import { manhwaStatuses } from "./ManhwaPortal";
import RatingEditor, { ratingLabel } from "../books/RatingEditor";
import { dateLabel, errorMessage } from "../books/presentation";
import "./manhwa.css";

const statuses = manhwaStatuses();
const visibleStatuses = (value: string) =>
  value === "up-next"
    ? [...statuses, ["up-next", "A continuación (anterior)"]]
    : statuses;
const publication = [
  ["", "Sin dato"],
  ["ongoing", "En publicación"],
  ["completed", "Terminada"],
  ["hiatus", "En pausa"],
  ["cancelled", "Cancelada"],
];
const statusLabel = (value: string) =>
  visibleStatuses(value).find(([key]) => key === value)?.[1] ?? value;
const maxChapter = 1_000_000;
function synopsisParts(value: string) {
  const lines = value.split("\n");
  const boundary = lines.findIndex((line) =>
    /^\s*(?:official\s+(?:translations?|(?:english |raw )?releases?)|official\s+(?:raw|english)|original\s+webtoon)\b/i.test(
      line.replace(/^[\s*[\]#]+/, ""),
    ),
  );
  return boundary < 0
    ? { text: value, sources: "" }
    : {
        text: lines.slice(0, boundary).join("\n").trim(),
        sources: lines.slice(boundary).join("\n"),
      };
}
function CommunityRating({
  snapshot,
  localOnly,
}: {
  snapshot?: Snapshot | null;
  localOnly: boolean;
}) {
  const [buckets, setBuckets] = useState<{ rating: number; count: number }[]>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const requested = useRef(false);
  const canExpand = !!snapshot && /^\d+$/.test(snapshot.id) && !localOnly;
  function load() {
    if (!canExpand || !snapshot || requested.current) return;
    requested.current = true;
    void Manhwa.CatalogRatings(snapshot.id)
      .then(setBuckets)
      .catch(() => setFailed(true));
  }
  return snapshot?.rating != null ? (
    <div
      className="external-rating is-badge manhwa-rating-detail"
      aria-label="Puntaje de MangaUpdates"
      onMouseEnter={load}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      data-open={open}
    >
      {canExpand ? (
        <button
          type="button"
          className="quiet"
          aria-label="Desglose de calificaciones"
          aria-expanded={open}
          onFocus={load}
          onClick={() => {
            load();
            setOpen(!open);
          }}
        >
          <strong>{ratingLabel(snapshot.rating)}</strong>
        </button>
      ) : (
        <strong>{ratingLabel(snapshot.rating)}</strong>
      )}
      <small>
        {snapshot.votes} {snapshot.votes === 1 ? "voto" : "votos"}
      </small>
      {canExpand && (
        <div
          className="manhwa-rating-popover"
          role="group"
          aria-label="Votos por puntaje"
        >
          <strong className="manhwa-rating-source">MangaUpdates</strong>
          {failed ? (
            "Desglose no disponible."
          ) : !buckets ? (
            "Cargando desglose…"
          ) : !buckets.length ? (
            "Sin desglose disponible."
          ) : (
            <dl>
              {buckets.map(({ rating, count }) => (
                <div key={rating}>
                  <dt>{rating}/10</dt>
                  <dd>{count} votos</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  ) : null;
}
function ManhwaTerms({ entry }: { entry: Entry }) {
  return (
    [
      ["genres", "Géneros", "genre"],
      ["tags", "Etiquetas", "tag"],
    ] as const
  ).map(([key, label, kind]) => {
    const names = entryTerms(entry, key);
    const chips = (list: string[]) => (
      <div className="classification-terms">
        {list.map((name) => (
          <span className="classification-chip" key={name}>
            {name}
          </span>
        ))}
      </div>
    );
    return names.length ? (
      <div
        key={key}
        className={`classification-row manhwa-profile-terms is-${kind}`}
      >
        <strong>{label}</strong>
        {chips(names.slice(0, 10))}
        {names.length > 10 && (
          <details>
            <summary>Ver {names.length - 10} más</summary>
            {chips(names.slice(10))}
          </details>
        )}
      </div>
    ) : null;
  });
}
const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="manhwa-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Editor({
  entry,
  busy,
  onSave,
  onClose,
  onDirty,
}: {
  entry: Entry;
  busy: boolean;
  onSave: (entry: Entry) => void;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState(entry);
  const [fileError, setFileError] = useState("");
  const [readingCover, setReadingCover] = useState(false);
  const [lists, setLists] = useState({
    alternativeTitles: entry.alternativeTitles?.join("\n") ?? "",
    authors: entry.authors?.join("\n") ?? "",
    artists: entry.artists?.join("\n") ?? "",
    genres: entry.classification.genres?.join("\n") ?? "",
    tags: entry.classification.tags?.join("\n") ?? "",
  });
  function update<K extends keyof Entry>(key: K, value: Entry[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    onDirty(true);
  }
  const fields = [
    ["alternativeTitles", "Títulos alternativos"],
    ["authors", "Autoría"],
    ["artists", "Arte"],
    ["genres", "Géneros"],
    ["tags", "Etiquetas"],
  ] as const;
  return (
    <form
      className="portal-card manhwa-editor"
      aria-label="Editar ficha de manhwa"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !readingCover)
          onSave({
            ...draft,
            alternativeTitles: lines(lists.alternativeTitles),
            authors: lines(lists.authors),
            artists: lines(lists.artists),
            classification: {
              genres: lines(lists.genres),
              tags: lines(lists.tags),
              hidden: [],
            },
          });
      }}
    >
      <h1>{entry.id ? "Editar manhwa" : "Añadir manhwa"}</h1>
      <fieldset disabled={busy}>
        <div className="manhwa-fields">
          <Field label="Título">
            <input
              required
              maxLength={512}
              value={draft.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </Field>
          <Field label="Estado de lectura">
            <select
              value={draft.status}
              onChange={(e) => update("status", e.target.value)}
            >
              {visibleStatuses(draft.status).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Estado de publicación">
            <select
              value={draft.publicationStatus}
              onChange={(e) => update("publicationStatus", e.target.value)}
            >
              {publication.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Último capítulo leído">
            <input
              type="number"
              required
              min={0}
              max={maxChapter}
              step={1}
              value={draft.chapter}
              onChange={(e) => update("chapter", Number(e.target.value))}
            />
          </Field>
          {(
            [
              ["originalChapters", "Capítulos publicados en el original"],
              ["translatedChapter", "Último capítulo traducido"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                type="number"
                min={0}
                max={maxChapter}
                step={1}
                placeholder="Sin dato"
                value={draft[key] ?? ""}
                onChange={(e) =>
                  update(
                    key,
                    e.target.value === "" ? null : Number(e.target.value),
                  )
                }
              />
            </Field>
          ))}
          <Field label="Idioma de traducción">
            <input
              maxLength={35}
              value={draft.translationLanguage}
              placeholder="en"
              onChange={(e) => update("translationLanguage", e.target.value)}
            />
          </Field>
          <Field label="Fuente de traducción">
            <input
              maxLength={2048}
              value={draft.translationSource}
              placeholder="Plataforma o grupo (opcional)"
              onChange={(e) => update("translationSource", e.target.value)}
            />
          </Field>
          <Field label="Fecha de inicio">
            <input
              type="date"
              value={draft.startedOn}
              onChange={(e) => update("startedOn", e.target.value)}
            />
          </Field>
          <Field label="Fecha de finalización">
            <input
              type="date"
              min={draft.startedOn || undefined}
              value={draft.finishedOn}
              onChange={(e) => update("finishedOn", e.target.value)}
            />
          </Field>
          {fields.map(([key, label]) => (
            <Field key={key} label={label}>
              <textarea
                rows={2}
                placeholder="Uno por línea"
                value={lists[key]}
                onChange={(e) => {
                  setLists({ ...lists, [key]: e.target.value });
                  onDirty(true);
                }}
              />
            </Field>
          ))}
          <Field label="Portada local (PNG o JPG, hasta 1 MB)">
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={readingCover}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (
                  !["image/png", "image/jpeg"].includes(file.type) ||
                  file.size > 1024 * 1024
                ) {
                  setFileError("Elegí una imagen PNG o JPG de hasta 1 MB.");
                  return;
                }
                setFileError("");
                setReadingCover(true);
                onDirty(true);
                const reader = new FileReader();
                reader.onload = () => {
                  setReadingCover(false);
                  if (typeof reader.result === "string")
                    update("cover", reader.result);
                };
                reader.onerror = () => {
                  setReadingCover(false);
                  setFileError("No se pudo leer la portada.");
                };
                reader.readAsDataURL(file);
              }}
            />
          </Field>
        </div>
        {fileError && (
          <p className="error-banner" role="alert">
            {fileError}
          </p>
        )}
        {draft.cover && (
          <div className="manhwa-cover-edit">
            <Cover entry={draft} />
            <button
              type="button"
              className="quiet"
              disabled={readingCover}
              onClick={() => update("cover", "")}
            >
              Quitar portada
            </button>
          </div>
        )}
        <Field label="Sinopsis">
          <textarea
            rows={4}
            maxLength={64000}
            value={draft.synopsis}
            onChange={(e) => update("synopsis", e.target.value)}
          />
        </Field>
        <Field label="Notas personales">
          <textarea
            rows={3}
            maxLength={64000}
            value={draft.notes}
            onChange={(e) => update("notes", e.target.value)}
          />
        </Field>
        <label className="manhwa-check">
          <input
            type="checkbox"
            checked={draft.favorite}
            onChange={(e) => update("favorite", e.target.checked)}
          />{" "}
          Favorito
        </label>
        <Field label="Dónde lo leo">
          <input
            maxLength={2048}
            value={draft.readingLocation ?? ""}
            onChange={(e) => update("readingLocation", e.target.value)}
          />
        </Field>
        <label className="manhwa-check">
          <input
            type="checkbox"
            checked={!!draft.owned}
            onChange={(e) => update("owned", e.target.checked)}
          />{" "}
          En propiedad
        </label>
        <RatingEditor
          busy={busy}
          value={draft.rating}
          onSave={async (_, rating) => {
            update("rating", rating);
            return true;
          }}
        />
      </fieldset>
      <div className="catalog-actions">
        <button className="primary" disabled={busy || readingCover}>
          Guardar manhwa
        </button>
        <button
          type="button"
          className="quiet"
          disabled={busy || readingCover}
          onClick={onClose}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export default function ManhwaWorkspace({
  localOnly = false,
  canLeave,
  onBusy,
  onDirty,
}: {
  localOnly?: boolean;
  canLeave: () => boolean;
  onBusy: (busy: boolean) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [items, setItems] = useState<Entry[]>([]);
  const [localEntry, setSelected] = useState<Entry>();
  const [preview, setPreview] = useState<Entry>();
  const selected = preview ?? localEntry;
  const [copied, setCopied] = useState("");
  const [linkTarget, setLinkTarget] = useState<Entry>();
  const [notes, setNotes] = useState("");
  const [location, setLocation] = useState("");
  const [editing, setEditing] = useState<Entry>();
  const [chapter, setChapter] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"portal" | "list" | "choices">("portal");
  const [terms, setTerms] = useState<TermFilters>(emptyTerms);
  const [facets, setFacets] = useState({
    publication: "all",
    length: "all",
    ownership: "all",
  });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [reload, setReload] = useState(0);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const writing = useRef(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    Manhwa.List()
      .then((rows) => {
        if (active) {
          setItems(rows);
          setHasLoaded(true);
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  useEffect(() => {
    if (localOnly || !hasLoaded) return;
    let active = true;
    setChecking(true);
    setCheckError("");
    void Manhwa.CheckReleases()
      .catch((err) => {
        if (active) setCheckError(errorMessage(err));
      })
      .then(async () => {
        if (!active) return;
        const byID = new Map(
          (await Manhwa.List()).map((item) => [item.id, item]),
        );
        if (!active) return;
        const merge = (item: Entry) => {
          const fresh = byID.get(item.id);
          if (
            !fresh?.releaseCheck ||
            fresh.catalog?.id !== item.catalog?.id ||
            fresh.translationGroupId !== item.translationGroupId ||
            fresh.translationLanguage !== item.translationLanguage ||
            fresh.releaseCheck.checkedAt <= (item.releaseCheck?.checkedAt ?? "")
          )
            return item;
          return { ...item, releaseCheck: fresh.releaseCheck };
        };
        setItems((current) => current.map(merge));
        setSelected((current) => (current ? merge(current) : current));
      })
      .catch((err) => {
        if (active) setCheckError(errorMessage(err));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [hasLoaded, localOnly]);
  function show(entry: Entry | undefined) {
    setPreview(undefined);
    setSelected(entry);
    setNotes(entry?.notes ?? "");
    setLocation(entry?.readingLocation ?? "");
    setChapter(entry ? String(entry.chapter) : "");
    setError("");
    onDirty(false);
  }
  async function run<T>(
    operation: () => PromiseLike<T>,
    accept: (result: T) => void,
  ) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      accept(await operation());
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  function remember(result: Entry) {
    setItems((current) => [
      ...current.filter((item) => item.id !== result.id),
      result,
    ]);
    setEditing(undefined);
    show(result);
  }
  function previewCatalog(candidate: Candidate, target?: Entry) {
    void run(
      () => Manhwa.PreviewCatalog(candidate.id),
      (snapshot: Snapshot) => {
        setLinkTarget(target);
        setPreview(new Entry({ title: snapshot.title, catalog: snapshot }));
      },
    );
  }
  const ordered = [...items].sort(
    (a, b) =>
      a.title.localeCompare(b.title, "es", { numeric: true }) ||
      a.id.localeCompare(b.id),
  );
  const visible = ordered.filter(
    (item) =>
      (!filter || item.status === filter) &&
      [
        item.title,
        ...(item.alternativeTitles ?? []),
        ...(item.authors ?? []),
        ...(item.artists ?? []),
      ].some((text) =>
        text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
  );
  const draftChapter =
    /^\d+$/.test(chapter) && Number(chapter) <= maxChapter
      ? Number(chapter)
      : null;
  const list = useManhwaSort(visible, [
    ["Título", (e) => e.title],
    [
      "Autoría",
      (e) => e.authors?.join(" · ") || e.catalog?.authors?.join(" · "),
    ],
    ["Estado", (e) => statuses.findIndex(([status]) => status === e.status)],
    ["Progreso", (e) => e.chapter],
    ["Puntaje personal", (e) => e.rating],
  ]);
  const chapterDirty = !!selected && chapter !== String(selected.chapter);
  const locationDirty =
    !preview && !!selected && location !== (selected.readingLocation ?? "");
  function rememberTracking(result: Entry) {
    setItems((current) =>
      current.map((item) => (item.id === result.id ? result : item)),
    );
    setSelected(result);
    setChapter(String(result.chapter));
    onDirty(
      notes !== result.notes || location !== (result.readingLocation ?? ""),
    );
  }
  const saveChapter = (value: number) =>
    selected &&
    run(() => Manhwa.SetChapter(selected.id, value), rememberTracking);
  const catalog = selected?.catalog;
  return (
    <section className="manhwa-workspace" aria-label="Biblioteca de manhwa">
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      {editing ? (
        <Editor
          key={editing.id || "new"}
          entry={editing}
          busy={busy}
          onDirty={onDirty}
          onClose={() => {
            if (canLeave()) {
              setEditing(undefined);
              setError("");
              onDirty(false);
            }
          }}
          onSave={(entry) => void run(() => Manhwa.Save(entry), remember)}
        />
      ) : selected ? (
        <>
          <button
            className="back-link"
            disabled={busy}
            onClick={() => {
              if (preview) setPreview(undefined);
              else if (canLeave()) show(undefined);
            }}
          >
            {preview
              ? "Volver"
              : view === "portal"
                ? "Volver al portal"
                : view === "choices"
                  ? "Volver a ¿Qué leo ahora?"
                  : "Volver al listado"}
          </button>
          <div
            className="manhwa-profile"
            aria-label={
              preview ? "Ficha de catálogo de manhwa" : "Ficha de manhwa"
            }
            role="region"
          >
            <Cover entry={selected} />
            <section className="portal-card manhwa-summary">
              <div className="card-heading">
                <div className="manhwa-title">
                  <h1>{selected.title}</h1>
                  <button
                    type="button"
                    className="quiet"
                    aria-label="Copiar título"
                    title="Copiar título"
                    onClick={() =>
                      void Clipboard.SetText(selected.title)
                        .then(() => setCopied(selected.title))
                        .catch(() => setError("No se pudo copiar el título."))
                    }
                  >
                    <span aria-hidden="true">⧉</span>
                  </button>
                  {copied === selected.title && (
                    <small role="status">Copiado</small>
                  )}
                </div>
                <CommunityRating
                  key={catalog?.id ?? "manual"}
                  snapshot={catalog}
                  localOnly={localOnly}
                />
              </div>
              <ProfileTabs
                key={preview ? `catalog:${catalog?.id}` : selected.id}
                tabs={[
                  {
                    label: "Resumen",
                    content: (
                      <>
                        {!!(
                          selected.alternativeTitles?.length ||
                          catalog?.alternativeTitles?.length
                        ) && (
                          <p>
                            {Array.from(
                              new Set([
                                ...(selected.alternativeTitles ?? []),
                                ...(catalog?.alternativeTitles ?? []),
                              ]),
                            ).join(" · ")}
                          </p>
                        )}
                        <dl className="profile-facts">
                          <dt>Autoría</dt>
                          <dd>
                            {selected.authors?.join(" · ") ||
                              catalog?.authors?.join(" · ") ||
                              "Sin dato"}
                          </dd>
                          <dt>Arte</dt>
                          <dd>
                            {selected.artists?.join(" · ") ||
                              catalog?.artists?.join(" · ") ||
                              "Sin dato"}
                          </dd>
                          <dt>Publicación</dt>
                          <dd>
                            {publication.find(
                              ([key]) =>
                                key ===
                                (selected.publicationStatus ||
                                  catalog?.publicationStatus ||
                                  ""),
                            )?.[1] ?? "Sin dato"}
                          </dd>
                          <dt>Capítulos del original</dt>
                          <dd>
                            {selected.originalChapters ??
                              catalog?.originalChapters ??
                              "Sin dato"}
                          </dd>
                          <dt>Último capítulo traducido</dt>
                          <dd>
                            {selected.translatedChapter ?? "Sin dato"}
                            {selected.releaseCheck?.chapter != null && (
                              <small>
                                {" "}
                                · {selected.releaseCheck.chapter} registrado
                                para el grupo seguido
                              </small>
                            )}
                          </dd>
                          <dt>Idioma de traducción</dt>
                          <dd>
                            {selected.translationLanguage === "en"
                              ? "Inglés"
                              : selected.translationLanguage}
                          </dd>
                          <dt>Fuente seguida</dt>
                          <dd>
                            {selected.translationSource || "Sin especificar"}
                          </dd>
                        </dl>
                        {newChapter(selected) && (
                          <p role="status" className="manhwa-release-alert">
                            ! Cap. {selected.releaseCheck?.chapter} registrado ·
                            leíste hasta el {selected.chapter}
                          </p>
                        )}
                        {selected.releaseCheck && (
                          <p className="card-footnote">
                            Última comprobación:{" "}
                            {new Date(
                              selected.releaseCheck.checkedAt,
                            ).toLocaleString("es")}
                          </p>
                        )}
                        <ManhwaTerms entry={selected} />
                        {(selected.synopsis || catalog?.synopsis) && (
                          <DescriptionText
                            text={
                              selected.synopsis ||
                              synopsisParts(catalog?.synopsis ?? "").text
                            }
                            showSourceActions={false}
                          />
                        )}
                        <ManhwaProgress
                          chapter={selected.chapter}
                          total={
                            selected.originalChapters ??
                            catalog?.originalChapters
                          }
                          notes={catalog?.publicationNotes}
                        />
                      </>
                    ),
                  },
                  {
                    label: "Notas",
                    content: (
                      <>
                        <Field label="Notas personales">
                          <textarea
                            rows={5}
                            maxLength={64000}
                            value={preview ? "" : notes}
                            disabled={busy || !!preview}
                            onChange={(e) => {
                              setNotes(e.target.value);
                              onDirty(
                                e.target.value !== selected.notes ||
                                  chapterDirty ||
                                  location !== (selected.readingLocation ?? ""),
                              );
                            }}
                          />
                        </Field>
                        <button
                          className="secondary"
                          disabled={
                            busy ||
                            !!preview ||
                            chapterDirty ||
                            notes === selected.notes
                          }
                          onClick={() =>
                            void run(
                              () => Manhwa.Save({ ...selected, notes }),
                              rememberTracking,
                            )
                          }
                        >
                          Guardar notas
                        </button>
                      </>
                    ),
                  },
                  {
                    label: "Metadata",
                    content: (
                      <>
                        {!catalog && !localOnly && (
                          <CatalogSearch
                            key={selected.id}
                            entry={selected}
                            busy={busy || chapterDirty}
                            onPreview={(item) => {
                              if (canLeave()) previewCatalog(item, selected);
                            }}
                          />
                        )}
                        <CatalogSources
                          panel="metadata"
                          entry={selected}
                          busy={
                            busy ||
                            chapterDirty ||
                            notes !== selected.notes ||
                            locationDirty
                          }
                          localOnly={localOnly || !!preview}
                          onGroup={(id) =>
                            void run(
                              () => Manhwa.FollowGroup(selected.id, id),
                              remember,
                            )
                          }
                          onRefresh={() =>
                            void run(
                              () => Manhwa.RefreshCatalog(selected.id),
                              remember,
                            )
                          }
                        />
                      </>
                    ),
                  },
                  ...(
                    [
                      ["official", "Traducciones oficiales"],
                      ["groups", "Scanlation"],
                    ] as const
                  ).map(([panel, label]) => ({
                    label,
                    content: catalog ? (
                      <CatalogSources
                        panel={panel}
                        entry={selected}
                        busy={busy || !!preview}
                        localOnly={localOnly}
                        onGroup={() => {}}
                        onRefresh={() => {}}
                      />
                    ) : (
                      <p>Sin catálogo vinculado.</p>
                    ),
                  })),
                  {
                    label: "Seguimiento",
                    content: (
                      <>
                        <Field label="Dónde lo leo">
                          <input
                            maxLength={2048}
                            value={preview ? "" : location}
                            disabled={busy || !!preview}
                            onChange={(e) => {
                              setLocation(e.target.value);
                              onDirty(
                                e.target.value !==
                                  (selected.readingLocation ?? "") ||
                                  chapterDirty ||
                                  notes !== selected.notes,
                              );
                            }}
                          />
                        </Field>
                        <button
                          className="secondary"
                          disabled={
                            busy ||
                            !!preview ||
                            chapterDirty ||
                            location === (selected.readingLocation ?? "")
                          }
                          onClick={() =>
                            void run(
                              () =>
                                Manhwa.Save({
                                  ...selected,
                                  readingLocation: location,
                                }),
                              rememberTracking,
                            )
                          }
                        >
                          Guardar lugar de lectura
                        </button>
                        <label className="manhwa-check">
                          <input
                            type="checkbox"
                            checked={!!selected.adultEdition}
                            disabled={
                              busy ||
                              !!preview ||
                              chapterDirty ||
                              notes !== selected.notes ||
                              location !== (selected.readingLocation ?? "")
                            }
                            onChange={(e) =>
                              void run(
                                () =>
                                  Manhwa.Save({
                                    ...selected,
                                    adultEdition: e.target.checked,
                                  }),
                                remember,
                              )
                            }
                          />{" "}
                          Tiene edición R+19
                        </label>
                        <CatalogSources
                          panel="tracking"
                          entry={selected}
                          busy={
                            busy ||
                            !!preview ||
                            chapterDirty ||
                            notes !== selected.notes ||
                            location !== (selected.readingLocation ?? "")
                          }
                          localOnly={localOnly}
                          onGroup={(id) =>
                            void run(
                              () => Manhwa.FollowGroup(selected.id, id),
                              remember,
                            )
                          }
                          onRefresh={() => {}}
                        />
                      </>
                    ),
                  },
                  {
                    label: "Enlaces",
                    content:
                      catalog && synopsisParts(catalog.synopsis).sources ? (
                        <DescriptionText
                          text={synopsisParts(catalog.synopsis).sources}
                          showSourceActions={false}
                        />
                      ) : (
                        <p>Sin enlaces adicionales en la sinopsis.</p>
                      ),
                  },
                  {
                    label: "Identificadores y fuentes",
                    content: (
                      <dl className="profile-facts">
                        <dt>ID local</dt>
                        <dd>{selected.id || "No agregada"}</dd>
                        <dt>ID de MangaUpdates</dt>
                        <dd>
                          {catalog && !catalog.id.startsWith("mangadex:")
                            ? catalog.id
                            : "Sin dato"}
                        </dd>
                        {catalog?.mangaDexId && (
                          <>
                            <dt>ID de MangaDex</dt>
                            <dd>{catalog.mangaDexId}</dd>
                          </>
                        )}
                        <dt>Fuente de metadata</dt>
                        <dd>
                          {catalog
                            ? catalog.id.startsWith("mangadex:")
                              ? "MangaDex"
                              : catalog.mangaDexId
                                ? "MangaUpdates · MangaDex (complemento)"
                                : "MangaUpdates"
                            : "Registro manual"}
                        </dd>
                        <dt>Última actualización</dt>
                        <dd>
                          {catalog?.fetchedAt
                            ? new Date(catalog.fetchedAt).toLocaleString("es")
                            : "Sin dato"}
                        </dd>
                        {selected.translationGroupId && (
                          <>
                            <dt>ID del grupo seguido</dt>
                            <dd>{selected.translationGroupId}</dd>
                          </>
                        )}
                      </dl>
                    ),
                  },
                ]}
              />
            </section>
            <section
              className="portal-card manhwa-tracking"
              aria-label="Seguimiento"
            >
              {preview && (
                <button
                  className="primary"
                  disabled={busy || localOnly}
                  onClick={() =>
                    void run(
                      () =>
                        Manhwa.LinkCatalog(
                          linkTarget?.id ?? "",
                          preview.catalog!.id,
                        ),
                      remember,
                    )
                  }
                >
                  {linkTarget ? "Confirmar vínculo" : "Añadir a mi biblioteca"}
                </button>
              )}
              <h2>Seguimiento</h2>
              <fieldset disabled={!!preview || busy}>
                <Field label="Estado de lectura">
                  <select
                    value={selected.status}
                    disabled={
                      busy ||
                      chapterDirty ||
                      notes !== selected.notes ||
                      locationDirty
                    }
                    onChange={(e) =>
                      void run(
                        () => Manhwa.SetStatus(selected.id, e.target.value),
                        rememberTracking,
                      )
                    }
                  >
                    {visibleStatuses(selected.status).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    e.currentTarget.querySelector("input")?.blur();
                  }}
                >
                  <span>Último capítulo leído</span>
                  <div className="manhwa-chapter">
                    <button
                      type="button"
                      className="secondary"
                      aria-label="Restar un capítulo"
                      disabled={busy || chapterDirty || selected.chapter <= 0}
                      onClick={() => void saveChapter(selected.chapter - 1)}
                    >
                      −1
                    </button>
                    <input
                      aria-label="Último capítulo leído"
                      inputMode="numeric"
                      value={chapter}
                      disabled={busy}
                      onBlur={() => {
                        if (!chapterDirty || busy) return;
                        if (
                          draftChapter === null ||
                          draftChapter === selected.chapter
                        ) {
                          setChapter(String(selected.chapter));
                          onDirty(notes !== selected.notes || locationDirty);
                          if (draftChapter === null)
                            setError(
                              "Ingresá un capítulo entero entre 0 y 1.000.000.",
                            );
                        } else void saveChapter(draftChapter);
                      }}
                      onChange={(e) => {
                        setChapter(e.target.value);
                        onDirty(
                          e.target.value !== String(selected.chapter) ||
                            notes !== selected.notes ||
                            locationDirty,
                        );
                      }}
                    />
                    <button
                      type="button"
                      className="secondary"
                      aria-label="Sumar un capítulo"
                      disabled={
                        busy || chapterDirty || selected.chapter >= maxChapter
                      }
                      onClick={() => void saveChapter(selected.chapter + 1)}
                    >
                      +1
                    </button>
                  </div>
                </form>
                <RatingEditor
                  value={selected.rating}
                  busy={
                    busy ||
                    chapterDirty ||
                    notes !== selected.notes ||
                    locationDirty
                  }
                  onSave={(_, rating) =>
                    run(() => Manhwa.Save({ ...selected, rating }), remember)
                  }
                />
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={selected.favorite}
                  disabled={
                    busy ||
                    chapterDirty ||
                    notes !== selected.notes ||
                    locationDirty
                  }
                  onClick={() =>
                    void run(
                      () =>
                        Manhwa.Save({
                          ...selected,
                          favorite: !selected.favorite,
                        }),
                      remember,
                    )
                  }
                >
                  Favorito
                </button>
                <label className="manhwa-check">
                  <input
                    type="checkbox"
                    checked={!!selected.owned}
                    disabled={
                      busy ||
                      chapterDirty ||
                      notes !== selected.notes ||
                      locationDirty
                    }
                    onChange={(e) =>
                      void run(
                        () =>
                          Manhwa.Save({ ...selected, owned: e.target.checked }),
                        remember,
                      )
                    }
                  />{" "}
                  En propiedad
                </label>
                {selected.readingLocation && (
                  <p className="manhwa-reading-location">
                    <strong>Dónde lo leo:</strong> {selected.readingLocation}
                  </p>
                )}
                <dl className="profile-facts">
                  <dt>Inicio</dt>
                  <dd>{dateLabel(selected.startedOn)}</dd>
                  <dt>Finalización</dt>
                  <dd>{dateLabel(selected.finishedOn)}</dd>
                </dl>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (canLeave()) {
                      onDirty(false);
                      setChapter(String(selected.chapter));
                      setEditing(selected);
                      setError("");
                    }
                  }}
                >
                  Editar ficha
                </button>
                <button
                  type="button"
                  className="quiet danger-text"
                  disabled={busy}
                  onClick={() => {
                    if (
                      canLeave() &&
                      window.confirm(
                        `¿Eliminar «${selected.title}» de la biblioteca?`,
                      )
                    )
                      void run(
                        () => Manhwa.Delete(selected.id),
                        () => {
                          setItems((current) =>
                            current.filter((item) => item.id !== selected.id),
                          );
                          show(undefined);
                        },
                      );
                  }}
                >
                  Eliminar manhwa
                </button>
              </fieldset>
            </section>
          </div>
        </>
      ) : (
        <>
          {!localOnly && checking && (
            <p role="status">Comprobando novedades de traducción…</p>
          )}
          {!localOnly && checkError && (
            <p className="card-footnote">
              No se completó la revisión: {checkError}
            </p>
          )}
          {view !== "portal" && (
            <div className="list-navigation">
              <button
                className="back-link list-back"
                onClick={() => setView("portal")}
              >
                Volver al portal
              </button>
              {view === "list" && (
                <nav className="status-tabs" aria-label="Estados de manhwa">
                  <button
                    aria-pressed={filter === ""}
                    onClick={() => setFilter("")}
                  >
                    Todos
                  </button>
                  {visibleStatuses(
                    items.some((item) => item.status === "up-next")
                      ? "up-next"
                      : "",
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              )}
            </div>
          )}
          <div className="page-heading">
            <h1 className="manhwa-page-title">
              Manhwa{view === "choices" && <span>¿Qué leo ahora?</span>}
            </h1>
            <button
              type="button"
              className="primary"
              disabled={busy || !hasLoaded}
              onClick={() => {
                setError("");
                setEditing(
                  new Entry({ status: "to-read", translationLanguage: "en" }),
                );
              }}
            >
              Añadir manhwa
            </button>
          </div>
          {view !== "choices" && hasLoaded && (
            <CatalogSearch
              key={view}
              busy={busy}
              localOnly={localOnly}
              items={items}
              onLocal={show}
              onPreview={previewCatalog}
              initialQuery={view === "list" ? query : ""}
              onQueryChange={view === "list" ? setQuery : undefined}
              onAll={(value) => {
                setQuery(value);
                setFilter("");
                setView("list");
              }}
            />
          )}
          {loading ? (
            <p role="status">Cargando manhwa…</p>
          ) : !hasLoaded ? (
            <button
              className="secondary"
              onClick={() => {
                setError("");
                setReload((value) => value + 1);
              }}
            >
              Reintentar
            </button>
          ) : view === "choices" ? (
            <ReadingChoices
              facets={facets}
              onFacets={setFacets}
              entries={ordered}
              terms={terms}
              onTerms={setTerms}
              open={show}
            />
          ) : view === "portal" ? (
            <>
              <ManhwaPortal
                entries={ordered}
                open={show}
                browse={(status) => {
                  setFilter(status);
                  setQuery("");
                  setView("list");
                }}
                explore={() => setView("choices")}
              />
              {!items.length && (
                <p className="card-footnote">
                  Añadí tu primer manhwa para seguir sus capítulos.
                </p>
              )}
            </>
          ) : !visible.length ? (
            <p className="empty-state">
              {items.length
                ? "No hay coincidencias en este listado."
                : "Añadí tu primer manhwa para seguir sus capítulos."}
            </p>
          ) : (
            <div className="novel-list-table-wrap">
              <table
                className="novel-list-table manhwa-table"
                aria-label="Listado de manhwa"
              >
                {list.headers}
                <tbody>
                  {list.rows.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <button
                          className="quiet manhwa-title-link"
                          onClick={() => show(entry)}
                        >
                          <span
                            className="manhwa-table-cover"
                            aria-hidden="true"
                          >
                            <Cover entry={entry} />
                          </span>
                          {entry.title}
                        </button>
                        <ReleaseBadge entry={entry} />
                      </td>
                      <td>
                        {entry.authors?.join(" · ") ||
                          entry.catalog?.authors?.join(" · ") ||
                          "—"}
                      </td>
                      <td>{statusLabel(entry.status)}</td>
                      <td>Cap. {entry.chapter}</td>
                      <td>
                        {entry.rating == null ? "—" : ratingLabel(entry.rating)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

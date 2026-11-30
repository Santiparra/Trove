import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Manhwa from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa";
import { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import DescriptionText from "../components/DescriptionText";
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
import RatingEditor, { ratingLabel } from "../books/RatingEditor";
import { dateLabel, errorMessage } from "../books/presentation";
import "./manhwa.css";

const statuses = [
  ["to-read", "Por leer"],
  ["up-next", "A continuación"],
  ["reading", "Leyendo"],
  ["caught-up", "Al día"],
  ["read", "Leído"],
  ["paused", "Pausado"],
  ["did-not-finish", "Sin terminar"],
];
const publication = [
  ["", "Sin dato"],
  ["ongoing", "En publicación"],
  ["completed", "Terminada"],
  ["hiatus", "En pausa"],
  ["cancelled", "Cancelada"],
];
const statusLabel = (value: string) =>
  statuses.find(([key]) => key === value)?.[1] ?? value;
const maxChapter = 1_000_000;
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
              {statuses.map(([value, label]) => (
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
  const [selected, setSelected] = useState<Entry>();
  const [editing, setEditing] = useState<Entry>();
  const [chapter, setChapter] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"portal" | "list" | "choices">("portal");
  const [terms, setTerms] = useState<TermFilters>(emptyTerms);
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
    setSelected(entry);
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
  const chapterDirty = !!selected && chapter !== String(selected.chapter);
  const saveChapter = (value: number) =>
    selected && run(() => Manhwa.SetChapter(selected.id, value), remember);
  const catalog = selected?.catalog;
  const classificationNames = (kind: "genres" | "tags") =>
    selected ? entryTerms(selected, kind) : [];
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
              if (canLeave()) show(undefined);
            }}
          >
            {view === "portal"
              ? "Volver al portal"
              : view === "choices"
                ? "Volver a ¿Qué leo ahora?"
                : "Volver al listado"}
          </button>
          <div
            className="manhwa-profile"
            aria-label="Ficha de manhwa"
            role="region"
          >
            <Cover entry={selected} />
            <section className="portal-card manhwa-summary">
              <h1>{selected.title}</h1>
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
              {catalog?.rating != null && (
                <p>
                  <strong>{ratingLabel(catalog.rating)}</strong> · MangaUpdates
                  · {catalog.votes} votos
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
                      · {selected.releaseCheck.chapter} registrado para el grupo
                      seguido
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
                <dd>{selected.translationSource || "Sin especificar"}</dd>
              </dl>
              {newChapter(selected) && (
                <p role="status" className="manhwa-release-alert">
                  ! Cap. {selected.releaseCheck?.chapter} registrado · leíste
                  hasta el {selected.chapter}
                </p>
              )}
              {selected.releaseCheck && (
                <p className="card-footnote">
                  Última comprobación:{" "}
                  {new Date(selected.releaseCheck.checkedAt).toLocaleString(
                    "es",
                  )}
                </p>
              )}
              {(
                [
                  ["genres", "Géneros", "genre"],
                  ["tags", "Etiquetas", "tag"],
                ] as const
              ).map(
                ([key, label, kind]) =>
                  !!classificationNames(key).length && (
                    <div key={key} className={`classification-row is-${kind}`}>
                      <strong>{label}</strong>
                      <div className="classification-terms">
                        {classificationNames(key).map((name) => (
                          <span key={name} className="classification-chip">
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ),
              )}
              {(selected.synopsis || catalog?.synopsis) && (
                <DescriptionText
                  text={selected.synopsis || catalog?.synopsis || ""}
                />
              )}
              {!catalog && !localOnly && (
                <CatalogSearch
                  key={selected.id}
                  entry={selected}
                  busy={busy || chapterDirty}
                  onLink={(id) =>
                    run(() => Manhwa.LinkCatalog(selected.id, id), remember)
                  }
                />
              )}
            </section>
            <section
              className="portal-card manhwa-tracking"
              aria-label="Seguimiento"
            >
              <h2>Seguimiento</h2>
              <Field label="Estado de lectura">
                <select
                  value={selected.status}
                  disabled={busy || chapterDirty}
                  onChange={(e) =>
                    void run(
                      () => Manhwa.SetStatus(selected.id, e.target.value),
                      remember,
                    )
                  }
                >
                  {statuses.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draftChapter !== null && chapterDirty)
                    void saveChapter(draftChapter);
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
                    onChange={(e) => {
                      setChapter(e.target.value);
                      onDirty(e.target.value !== String(selected.chapter));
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
                {chapterDirty && (
                  <div className="catalog-actions">
                    <button
                      className="primary"
                      disabled={busy || draftChapter === null}
                    >
                      Guardar capítulo
                    </button>
                    <button
                      type="button"
                      className="quiet"
                      disabled={busy}
                      onClick={() => {
                        setChapter(String(selected.chapter));
                        onDirty(false);
                      }}
                    >
                      Descartar
                    </button>
                  </div>
                )}
              </form>
              <RatingEditor
                value={selected.rating}
                busy={busy || chapterDirty}
                onSave={(_, rating) =>
                  run(() => Manhwa.Save({ ...selected, rating }), remember)
                }
              />
              <button
                type="button"
                className="secondary"
                aria-pressed={selected.favorite}
                disabled={busy || chapterDirty}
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
            </section>
            <CatalogSources
              entry={selected}
              busy={busy || chapterDirty}
              localOnly={localOnly}
              onGroup={(id) =>
                void run(() => Manhwa.FollowGroup(selected.id, id), remember)
              }
              onRefresh={() =>
                void run(() => Manhwa.RefreshCatalog(selected.id), remember)
              }
            />
            {selected.notes && (
              <section className="portal-card manhwa-notes">
                <h2>Notas personales</h2>
                <p>{selected.notes}</p>
              </section>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="page-heading">
            <h1>Manhwa</h1>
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
          {view !== "choices" && !localOnly && hasLoaded && (
            <CatalogSearch
              busy={busy}
              onLink={(id) => run(() => Manhwa.LinkCatalog("", id), remember)}
            />
          )}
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
                  {statuses.map(([value, label]) => (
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
          {view === "list" && (
            <div className="library-toolbar">
              <input
                type="search"
                aria-label="Buscar manhwa local"
                placeholder="Título, título alternativo o autoría…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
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
            <ul className="manhwa-list">
              {visible.map((entry) => (
                <li key={entry.id}>
                  <button className="quiet" onClick={() => show(entry)}>
                    <Cover entry={entry} />
                    <span>
                      <strong>{entry.title}</strong>
                      <ReleaseBadge entry={entry} />
                      <small>
                        {statusLabel(entry.status)} · Cap. {entry.chapter}
                        {entry.rating != null
                          ? ` · ${ratingLabel(entry.rating)}`
                          : ""}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

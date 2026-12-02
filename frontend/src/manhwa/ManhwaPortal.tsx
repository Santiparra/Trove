import { useManhwaSort } from "./ManhwaSort";
import type { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import CatalogImage from "../catalog/CatalogImage";
import ClassificationFilters, {
  type TermFilters,
} from "../catalog/ClassificationFilters";
import { ratingLabel } from "../books/RatingEditor";
import Icon from "../components/Icon";
import { novelColors } from "../novels/presentation";

export function manhwaStatuses(legacy = false): [string, string][] {
  return [
    ["reading", "Leyendo"],
    ["caught-up", "Al día"],
    ["paused", "Pausado"],
    ["read", "Completado"],
    ["did-not-finish", "Sin terminar"],
    ["to-read", "Por leer"],
    ...(legacy
      ? [["up-next", "A continuación (anterior)"] as [string, string]]
      : []),
  ];
}

const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const categories = ["genres", "tags"] as const;
const publication = {
  ongoing: "En publicación",
  completed: "Terminada",
  hiatus: "En pausa",
  cancelled: "Cancelada",
};

export function hasNewChapter(entry: Entry) {
  return (
    entry.status === "caught-up" &&
    (entry.releaseCheck?.chapter ?? 0) > entry.chapter
  );
}

export function entryTerms(entry: Entry, kind: keyof TermFilters) {
  const names = new Map<string, string>();
  for (const name of [
    ...(entry.classification[kind] ?? []),
    ...(entry.catalog?.classification[kind] ?? []),
  ]) {
    if (!names.has(key(name))) names.set(key(name), name);
  }
  return [...names.values()];
}

export function Cover({ entry }: { entry: Entry }) {
  return entry.cover ? (
    <img className="manhwa-cover" src={entry.cover} alt="" />
  ) : (
    <CatalogImage
      url={entry.catalog?.coverURL ?? ""}
      lazy
      fallback={
        <div
          className="manhwa-cover manhwa-cover-placeholder"
          aria-hidden="true"
        >
          {entry.title || "Manhwa"}
        </div>
      }
    />
  );
}

export function ReleaseBadge({ entry }: { entry: Entry }) {
  return hasNewChapter(entry) ? (
    <span
      className="manhwa-release-alert"
      aria-label="Capítulo nuevo"
      title={`Cap. ${entry.releaseCheck?.chapter} registrado`}
    >
      !
    </span>
  ) : null;
}

export function ManhwaPortal({
  entries,
  open,
  browse,
  explore,
}: {
  entries: Entry[];
  open: (entry: Entry) => void;
  browse: (status: string) => void;
  explore: () => void;
}) {
  const updates = entries.filter(hasNewChapter);
  const favorites = entries.filter((entry) => entry.favorite);
  const counts = manhwaStatuses(
    entries.some((item) => item.status === "up-next"),
  ).map(([status, label]) => ({
    status,
    label,
    count: entries.filter((item) => item.status === status).length,
  }));
  const color = (status: string) =>
    status === "caught-up" ? "#54b9af" : novelColors[status];
  return (
    <section className="manhwa-portal" aria-label="Portal de manhwa">
      <section className="portal-card novel-library-summary">
        <div className="card-heading">
          <h2>Tu biblioteca</h2>
          <strong className="novel-library-total">
            {entries.length}
            <small className="sr-only"> obras</small>
          </strong>
        </div>
        <div className="novel-state-counts">
          {counts.map(({ status, label, count }) => (
            <button key={status} onClick={() => browse(status)}>
              <span
                className="volume-state-dot"
                style={{ background: color(status) }}
              />
              <span>{label}</span>
              <strong>{count}</strong>
            </button>
          ))}
        </div>
        <div
          className="novel-distribution"
          aria-label="Distribución de estados"
        >
          {counts
            .filter(({ count }) => count > 0)
            .map(({ status, label, count }) => (
              <button
                key={status}
                type="button"
                style={{ background: color(status), flex: count }}
                title={`${label}: ${count}`}
                aria-label={`${label}: ${count} obras`}
                onClick={() => browse(status)}
              />
            ))}
        </div>
        <button className="novel-library-all" onClick={() => browse("")}>
          <Icon name="books" size={17} />
          <span>Ver todo el manhwa</span>
          <Icon name="chevron" size={15} />
        </button>
        <button className="novel-library-all" onClick={explore}>
          <span>¿Qué leo ahora?</span>
          <Icon name="chevron" size={15} />
        </button>
      </section>
      <div className="manhwa-portal-shelves">
        {(
          [
            ["reading", "Leyendo"],
            ["caught-up", "Al día"],
          ] as const
        ).map(([status, title]) => {
          const shelf = entries
            .filter((entry) => entry.status === status)
            .sort((a, b) =>
              status === "caught-up"
                ? Number(hasNewChapter(b)) - Number(hasNewChapter(a))
                : 0,
            );
          return (
            <section className="portal-card" key={status} aria-label={title}>
              <div className="card-heading">
                <h2>{title}</h2>
                <button className="quiet" onClick={() => browse(status)}>
                  Ver {title.toLowerCase()} ({shelf.length})
                </button>
              </div>
              {shelf.length ? (
                <ul className="manhwa-list">
                  {shelf.slice(0, 5).map((entry) => (
                    <li key={entry.id}>
                      <button className="quiet" onClick={() => open(entry)}>
                        <Cover entry={entry} />
                        <span>
                          <strong>{entry.title}</strong>
                          <ReleaseBadge entry={entry} />
                          <small>Cap. {entry.chapter}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="card-footnote">
                  Todavía no hay obras en este estado.
                </p>
              )}
            </section>
          );
        })}
        <section
          className="portal-card manhwa-updates"
          aria-label="Novedades de tus lecturas"
        >
          <div className="card-heading">
            <h2>Novedades de tus lecturas</h2>
            {updates.length > 3 && (
              <button className="quiet" onClick={() => browse("caught-up")}>
                Ver al día
              </button>
            )}
          </div>
          {updates.length ? (
            <ul className="manhwa-list">
              {updates.slice(0, 3).map((entry) => (
                <li key={entry.id}>
                  <button className="quiet" onClick={() => open(entry)}>
                    <strong>{entry.title}</strong>
                    <span>
                      <small>
                        Leíste hasta el {entry.chapter} · Cap.{" "}
                        {entry.releaseCheck?.chapter} registrado
                      </small>
                      {entry.translationSource && (
                        <small>{entry.translationSource}</small>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="card-footnote">
              No hay capítulos nuevos confirmados.
            </p>
          )}
          {entries.some(
            (entry) =>
              entry.status === "caught-up" &&
              (!entry.translationGroupId ||
                entry.translationLanguage.toLowerCase() !== "en"),
          ) && (
            <p className="card-footnote">
              Hay obras Al día sin seguimiento automático.
            </p>
          )}
        </section>
      </div>
      <section
        className="portal-card book-favorites"
        aria-label="Favoritos de todos los tiempos"
      >
        <div className="card-heading">
          <h2>Favoritos de todos los tiempos</h2>
          <span>{favorites.length}</span>
        </div>
        {favorites.length ? (
          <div className="book-favorite-covers">
            {favorites.map((entry) => (
              <button
                key={entry.id}
                className="cover-button book-favorite-cover"
                aria-label={`Abrir favorito ${entry.title}`}
                title={entry.title}
                onClick={() => open(entry)}
              >
                <Cover entry={entry} />
              </button>
            ))}
          </div>
        ) : (
          <p className="card-footnote">
            Marcá un manhwa como favorito para verlo acá.
          </p>
        )}
      </section>
    </section>
  );
}

function lengthBand(chapters: number | null | undefined) {
  if (chapters == null) return ["unknown", "Sin dato"];
  if (chapters < 100) return ["short", "Menos de 100"];
  if (chapters < 150) return ["medium", "100–149"];
  if (chapters <= 200) return ["long", "150–200"];
  return ["extended", "Más de 200"];
}

export type ReadingFacets = {
  publication: string;
  length: string;
  ownership: string;
};
export const defaultReadingFacets: ReadingFacets = {
  publication: "all",
  length: "all",
  ownership: "all",
};

export function ReadingChoices({
  facets,
  onFacets,
  entries,
  terms,
  onTerms,
  open,
}: {
  facets: ReadingFacets;
  onFacets: (facets: ReadingFacets) => void;
  entries: Entry[];
  terms: TermFilters;
  onTerms: (terms: TermFilters) => void;
  open: (entry: Entry) => void;
}) {
  const queue = entries.filter((entry) => entry.status === "to-read");
  const { publication: stateFilter, length: lengthFilter, ownership } = facets;
  const originalOf = (e: Entry) =>
    e.originalChapters ?? e.catalog?.originalChapters;
  const stateOf = (e: Entry) =>
    e.publicationStatus || e.catalog?.publicationStatus || "";
  const translationOf = (e: Entry) => {
    const original = originalOf(e),
      translated = e.translatedChapter ?? e.releaseCheck?.chapter;
    return original == null || translated == null
      ? undefined
      : Number(translated >= original);
  };
  const available: TermFilters = {
    genres: queue.flatMap((entry) => entryTerms(entry, "genres")),
    tags: queue.flatMap((entry) => entryTerms(entry, "tags")),
  };
  const matches = queue.filter(
    (entry) =>
      (stateFilter === "all" || stateOf(entry) === stateFilter) &&
      (ownership === "all" || !!entry.owned === (ownership === "owned")) &&
      (lengthFilter === "all" ||
        lengthBand(originalOf(entry))[0] === lengthFilter) &&
      categories.every(
        (kind) =>
          !terms[kind].length ||
          entryTerms(entry, kind).some((name) =>
            terms[kind].some((term) => key(term) === key(name)),
          ),
      ),
  );
  const table = useManhwaSort(matches, [
    ["Título", (e) => e.title],
    ["Año", (e) => e.catalog?.year],
    ["Publicación", (e) => publication[stateOf(e) as keyof typeof publication]],
    ["Puntaje comunitario", (e) => e.catalog?.rating],
    ["Original", originalOf],
    ["Traducido", translationOf],
    ["Géneros", (e) => entryTerms(e, "genres").join(", ")],
    ["Edición", (e) => Number(!!e.adultEdition)],
  ]);
  return (
    <section className="manhwa-choices" aria-label="¿Qué leo ahora?">
      <p className="card-footnote">
        Por leer · {matches.length} de {queue.length}
      </p>
      <ClassificationFilters
        value={terms}
        available={available}
        onChange={onTerms}
        busy={false}
        scopeLabel="Solo obras de Por leer"
        hasExtraFilters={Object.values(facets).some((value) => value !== "all")}
        onClear={() => {
          onTerms({ genres: [], tags: [] });
          onFacets(defaultReadingFacets);
        }}
        extraOptions={
          <>
            <label>
              Estado de publicación{" "}
              <select
                value={stateFilter}
                onChange={(e) =>
                  onFacets({ ...facets, publication: e.target.value })
                }
              >
                <option value="all">Todos</option>
                {Object.entries(publication).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                <option value="">Sin dato</option>
              </select>
            </label>
            <label>
              Longitud del original{" "}
              <select
                value={lengthFilter}
                onChange={(e) =>
                  onFacets({ ...facets, length: e.target.value })
                }
              >
                <option value="all">Todas</option>
                <option value="short">Corto · menos de 100</option>
                <option value="medium">Medio · 100–149</option>
                <option value="long">Medio largo · 150–200</option>
                <option value="extended">Largo · más de 200</option>
                <option value="unknown">Sin dato</option>
              </select>
            </label>
            <label>
              Propiedad{" "}
              <select
                value={ownership}
                onChange={(e) =>
                  onFacets({ ...facets, ownership: e.target.value })
                }
              >
                <option value="all">Todas</option>
                <option value="owned">En propiedad</option>
                <option value="not-owned">Sin propiedad</option>
              </select>
            </label>
          </>
        }
      />
      {matches.length ? (
        <div className="novel-list-table-wrap">
          <table
            className="novel-list-table manhwa-table manhwa-choices-table"
            aria-label="Listado para elegir lectura"
          >
            {table.headers}
            <tbody>
              {table.rows.map((entry) => {
                const original =
                  entry.originalChapters ?? entry.catalog?.originalChapters;
                const translated =
                  entry.translatedChapter ?? entry.releaseCheck?.chapter;
                const state =
                  entry.publicationStatus ||
                  entry.catalog?.publicationStatus ||
                  "";
                const rating = entry.catalog?.rating;
                const [length] = lengthBand(original);
                const translation =
                  translated == null || original == null
                    ? "unknown"
                    : translated >= original
                      ? "high"
                      : "mid";
                return (
                  <tr className="manhwa-choice" key={entry.id}>
                    <td>
                      <button
                        className="quiet manhwa-choice-title"
                        onClick={() => open(entry)}
                      >
                        <span className="manhwa-table-cover" aria-hidden="true">
                          <Cover entry={entry} />
                        </span>
                        <strong>{entry.title}</strong>
                      </button>
                    </td>
                    <td>{entry.catalog?.year || "—"}</td>
                    <td>
                      <span data-tone={state}>
                        {publication[state as keyof typeof publication] ??
                          "Publicación sin dato"}
                      </span>
                    </td>
                    <td>
                      <span
                        data-tone={
                          rating == null
                            ? "unknown"
                            : rating >= 8
                              ? "high"
                              : rating >= 6
                                ? "mid"
                                : "low"
                        }
                      >
                        {rating == null
                          ? "Sin nota comunitaria"
                          : `★ ${ratingLabel(rating)} · ${entry.catalog?.votes ?? 0} votos`}
                      </span>
                    </td>
                    <td>
                      <span data-tone={length}>
                        {original == null ? "Sin dato" : `${original} caps.`}
                      </span>
                    </td>
                    <td>
                      <span data-tone={translation}>
                        {translation === "unknown"
                          ? "Sin dato"
                          : translation === "high"
                            ? "Al día"
                            : "En progreso"}
                      </span>
                      {entry.translationLanguage && (
                        <small>
                          {entry.translationLanguage.toLowerCase() === "en"
                            ? "Inglés"
                            : entry.translationLanguage}
                        </small>
                      )}
                    </td>
                    <td>
                      {(["genres"] as const).map((kind) => {
                        const names = entryTerms(entry, kind);
                        const chips = (values: string[]) => (
                          <div className="classification-terms">
                            {values.map((name) => (
                              <button
                                type="button"
                                className="classification-chip quiet"
                                key={name}
                                aria-pressed={terms[kind].some(
                                  (term) => key(term) === key(name),
                                )}
                                onClick={() => {
                                  const active = terms[kind].some(
                                    (term) => key(term) === key(name),
                                  );
                                  onTerms({
                                    ...terms,
                                    [kind]: active
                                      ? terms[kind].filter(
                                          (term) => key(term) !== key(name),
                                        )
                                      : [...terms[kind], name],
                                  });
                                }}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        );
                        return (
                          <div
                            key={kind}
                            className="manhwa-choice-terms classification-row is-genre"
                          >
                            {names.length ? (
                              chips(names.slice(0, 3))
                            ) : (
                              <span className="card-footnote">Sin dato</span>
                            )}
                            {names.length > 3 && (
                              <details>
                                <summary>Ver {names.length - 3} más</summary>
                                {chips(names.slice(3))}
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </td>
                    <td>
                      {entry.adultEdition ? (
                        <span data-tone="adult">R+19</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-state">
          {queue.length
            ? "No hay obras de Por leer que coincidan con estos filtros."
            : "Marcá alguna obra como Por leer para explorarla acá."}
        </p>
      )}
    </section>
  );
}

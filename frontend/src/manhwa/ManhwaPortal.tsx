import type { Entry } from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import CatalogImage from "../catalog/CatalogImage";
import ClassificationFilters, {
  type TermFilters,
} from "../catalog/ClassificationFilters";
import { ratingLabel } from "../books/RatingEditor";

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
  const upcoming = entries.filter(hasNewChapter).length;
  return (
    <section className="manhwa-portal" aria-label="Portal de manhwa">
      <div className="portal-card manhwa-portal-heading">
        <div>
          <h2>Tu biblioteca</h2>
          <p>
            {entries.length} {entries.length === 1 ? "obra" : "obras"}
          </p>
        </div>
        <div className="state-links">
          {[
            ["to-read", "Por leer"],
            ["reading", "Leyendo"],
            ["caught-up", "Al día"],
            ["read", "Leído"],
            ["paused", "Pausado"],
            ["did-not-finish", "Sin terminar"],
            ...(entries.some((entry) => entry.status === "up-next")
              ? [["up-next", "A continuación (anterior)"]]
              : []),
          ].map(([status, label]) => (
            <button key={status} onClick={() => browse(status)}>
              <span>{label}</span>
              <strong>
                {entries.filter((entry) => entry.status === status).length}
              </strong>
            </button>
          ))}
        </div>
        <div className="catalog-actions">
          <button className="secondary" onClick={() => browse("")}>
            Ver todo el manhwa
          </button>
          <button className="primary" onClick={explore}>
            ¿Qué leo ahora?
          </button>
        </div>
      </div>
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
              {status === "caught-up" && upcoming > 0 && (
                <p className="card-footnote">
                  {upcoming === 1
                    ? "1 obra con novedades"
                    : `${upcoming} obras con novedades`}
                </p>
              )}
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
      </div>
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

export function ReadingChoices({
  entries,
  terms,
  onTerms,
  open,
}: {
  entries: Entry[];
  terms: TermFilters;
  onTerms: (terms: TermFilters) => void;
  open: (entry: Entry) => void;
}) {
  const queue = entries.filter((entry) => entry.status === "to-read");
  const available: TermFilters = {
    genres: queue.flatMap((entry) => entryTerms(entry, "genres")),
    tags: queue.flatMap((entry) => entryTerms(entry, "tags")),
  };
  const matches = queue.filter((entry) =>
    categories.every(
      (kind) =>
        !terms[kind].length ||
        entryTerms(entry, kind).some((name) =>
          terms[kind].some((term) => key(term) === key(name)),
        ),
    ),
  );
  return (
    <section className="manhwa-choices" aria-label="¿Qué leo ahora?">
      <div className="card-heading">
        <h2>¿Qué leo ahora?</h2>
        <span>
          Por leer · {matches.length} de {queue.length}
        </span>
      </div>
      <ClassificationFilters
        value={terms}
        available={available}
        onChange={onTerms}
        busy={false}
        scopeLabel="Solo obras de Por leer"
      />
      {matches.length ? (
        <div className="novel-list-table-wrap">
          <table
            className="novel-list-table manhwa-table manhwa-choices-table"
            aria-label="Listado para elegir lectura"
          >
            <thead>
              <tr>
                {[
                  "Carátula",
                  "Nombre",
                  "Publicación",
                  "Puntaje comunitario",
                  "Original",
                  "Traducido",
                  "Géneros y etiquetas",
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matches.map((entry) => {
                const original =
                  entry.originalChapters ?? entry.catalog?.originalChapters;
                const translated =
                  entry.translatedChapter ?? entry.releaseCheck?.chapter;
                const state =
                  entry.publicationStatus ||
                  entry.catalog?.publicationStatus ||
                  "";
                const rating = entry.catalog?.rating;
                const [length, label] = lengthBand(original);
                return (
                  <tr className="manhwa-choice" key={entry.id}>
                    <td>
                      <div className="manhwa-table-cover">
                        <Cover entry={entry} />
                      </div>
                    </td>
                    <td>
                      <button
                        className="quiet manhwa-choice-title"
                        onClick={() => open(entry)}
                      >
                        <strong>{entry.title}</strong>
                      </button>
                    </td>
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
                      {original ?? "Sin dato"}
                      {original != null && " caps."}{" "}
                      <small data-tone={length}>{label}</small>
                    </td>
                    <td>
                      {translated ?? "Sin dato"}
                      {translated != null && " caps."}
                      {entry.translationLanguage && (
                        <small>
                          {entry.translationLanguage.toLowerCase() === "en"
                            ? "Inglés"
                            : entry.translationLanguage}
                        </small>
                      )}
                    </td>
                    <td>
                      {categories.map((kind) => {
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
                            className={`manhwa-choice-terms classification-row ${kind === "genres" ? "is-genre" : "is-tag"}`}
                          >
                            <small>
                              {kind === "genres" ? "Géneros" : "Etiquetas"}
                            </small>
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

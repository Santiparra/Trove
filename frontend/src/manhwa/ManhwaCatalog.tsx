import { useEffect, useState } from "react";
import { Browser } from "@wailsio/runtime";
import * as Manhwa from "../../bindings/github.com/Santiparra/Trove/internal/desktop/manhwa";
import type {
  Candidate,
  Entry,
} from "../../bindings/github.com/Santiparra/Trove/internal/manhwa/models";
import { errorMessage } from "../books/presentation";

export function CatalogSearch({
  entry,
  busy,
  localOnly = false,
  items = [],
  onLocal,
  onPreview,
  onAll,
  onQueryChange,
  initialQuery = "",
}: {
  entry?: Entry;
  busy: boolean;
  localOnly?: boolean;
  items?: Entry[];
  onLocal?: (item: Entry) => void;
  onPreview: (item: Candidate) => void;
  onAll?: (query: string) => void;
  onQueryChange?: (query: string) => void;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(entry?.title ?? initialQuery);
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const term = query.trim();
  const local =
    term.length < 2
      ? []
      : items.filter((item) =>
          [
            item.title,
            ...(item.alternativeTitles ?? []),
            ...(item.authors ?? []),
            item.catalog?.title ?? "",
            ...(item.catalog?.alternativeTitles ?? []),
            ...(item.catalog?.authors ?? []),
          ].some((text) => text.toLowerCase().includes(term.toLowerCase())),
        );
  useEffect(() => {
    setResults(null);
    setError("");
    setLoading(false);
    if (!open || localOnly || term.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const hits = await Manhwa.SearchCatalog(term);
        if (active) setResults(hits);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, localOnly, term]);
  const remote = localOnly
    ? []
    : (results?.filter(
        (result) => !items.some((item) => item.catalog?.id === result.id),
      ) ?? []);
  function select(action: () => void) {
    setOpen(false);
    action();
  }
  return (
    <div
      className="search-root manhwa-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (onAll && term) select(() => onAll(term));
          else setOpen(true);
        }}
      >
        <input
          type="search"
          aria-label={
            entry ? "Buscar en catálogos para vincular" : "Buscar manhwa"
          }
          placeholder="Título, título alternativo o autoría…"
          value={query}
          maxLength={200}
          disabled={busy}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            onQueryChange?.(e.target.value);
            setResults(null);
            setOpen(true);
          }}
        />
      </form>
      {open && term.length >= 2 && (
        <div
          className="manhwa-search-results"
          aria-label="Resultados de manhwa"
        >
          {local.map((item) => (
            <button
              key={item.id}
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => select(() => onLocal?.(item))}
            >
              {item.title}
              <small>Tu biblioteca</small>
            </button>
          ))}
          {remote.map((item) => (
            <button
              key={item.id}
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => select(() => onPreview(item))}
            >
              {item.title}
              <small>
                {item.id.startsWith("mangadex:") ? "MangaDex" : "MangaUpdates"}
              </small>
            </button>
          ))}
          {onAll && (
            <button
              type="button"
              className="quiet"
              onClick={() => select(() => onAll(term))}
            >
              Ver todos los resultados locales
            </button>
          )}
          {loading && <p role="status">Buscando en catálogos…</p>}
          {error && <p role="alert">{error}</p>}
          {!loading &&
            !local.length &&
            !remote.length &&
            (localOnly || results) && <p>No hay manhwas que coincidan.</p>}
        </div>
      )}
    </div>
  );
}

function MangaDexAvailability({
  id,
  language,
  blocked,
}: {
  id: string;
  language: string;
  blocked: boolean;
}) {
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <div className="manhwa-dex-availability">
      <button
        type="button"
        className="secondary"
        disabled={blocked || loading}
        onClick={async () => {
          setLoading(true);
          setStatus("");
          try {
            const chapter = await Manhwa.MangaDexAvailability(id, language);
            setStatus(
              chapter == null
                ? `Sin capítulos numerados en MangaDex (${language}).`
                : `MangaDex (${language}) · hasta el cap. ${chapter} registrado.`,
            );
          } catch (err) {
            setStatus(errorMessage(err));
          } finally {
            setLoading(false);
          }
        }}
      >
        {loading
          ? "Consultando MangaDex…"
          : "Consultar disponibilidad en MangaDex"}
      </button>
      {status && <p role="status">{status}</p>}
      <small>
        Disponibilidad en MangaDex por idioma, independiente del grupo seguido.
      </small>
    </div>
  );
}

export function CatalogSources({
  entry,
  busy,
  localOnly,
  onGroup,
  onRefresh,
  panel,
}: {
  entry: Entry;
  busy: boolean;
  localOnly: boolean;
  onGroup: (id: string) => void;
  onRefresh: () => void;
  panel: "official" | "groups" | "tracking" | "metadata";
}) {
  const catalog = entry.catalog;
  const [error, setError] = useState("");
  if (!catalog) return null;
  const open = (url: string) =>
    void Browser.OpenURL(url).catch(() =>
      setError("No se pudo abrir el enlace."),
    );
  const seasons = catalog.publicationNotes
    .split("\n")
    .filter((line) => /^\s*(season\s+\d+|s\d+)\s*:/i.test(line));
  return (
    <section
      className="portal-card manhwa-notes manhwa-catalog"
      aria-label="Catálogo y traducciones"
    >
      {panel === "metadata" && (
        <div className="card-heading">
          <h2>Catálogo y traducciones</h2>
          <div className="catalog-actions">
            {catalog.url && (
              <button className="quiet" onClick={() => open(catalog.url)}>
                Ver ficha en{" "}
                {catalog.id.startsWith("mangadex:")
                  ? "MangaDex"
                  : "MangaUpdates"}
              </button>
            )}
            <button
              className="secondary"
              disabled={busy || localOnly}
              onClick={onRefresh}
            >
              Refrescar metadata
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {panel === "metadata" && seasons.length > 0 && (
        <div>
          <h3>Temporadas</h3>
          <ol className="manhwa-seasons">
            {seasons.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      )}
      {panel === "tracking" && catalog.mangaDexId && (
        <MangaDexAvailability
          key={`${catalog.mangaDexId}:${entry.translationLanguage || "en"}`}
          id={catalog.mangaDexId}
          language={entry.translationLanguage || "en"}
          blocked={localOnly || busy}
        />
      )}
      <div className="manhwa-source-columns">
        {panel === "official" && (
          <div>
            <h3>Traducciones oficiales</h3>
            {catalog.official?.length ? (
              <ul>
                {catalog.official.map((source, i) => (
                  <li key={`${source.id}:${i}`}>
                    {source.url ? (
                      <button
                        className="quiet"
                        onClick={() => open(source.url)}
                      >
                        {source.name}
                      </button>
                    ) : (
                      source.name
                    )}{" "}
                    · {source.language}
                    {source.notes && <small>{source.notes}</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card-footnote">
                Sin editoriales de traducción registradas.
              </p>
            )}
          </div>
        )}
        {(panel === "groups" || panel === "tracking") && (
          <div>
            {panel === "groups" && (
              <>
                <h3>Grupos de scanlation</h3>
                {catalog.groups?.length ? (
                  <ul>
                    {catalog.groups.map((group) => (
                      <li key={group.id}>
                        {group.url ? (
                          <button
                            className="quiet"
                            onClick={() => open(group.url)}
                          >
                            {group.name}
                          </button>
                        ) : (
                          group.name
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="card-footnote">
                    Sin grupos en los registros recientes.
                  </p>
                )}
              </>
            )}
            {panel === "tracking" &&
              !!(catalog.groups?.length || entry.translationGroupId) && (
                <label className="manhwa-field">
                  <span>Grupo que seguís en inglés</span>
                  <select
                    disabled={
                      busy || entry.translationLanguage.toLowerCase() !== "en"
                    }
                    value={entry.translationGroupId ?? ""}
                    onChange={(e) => onGroup(e.target.value)}
                  >
                    <option value="">Sin seguimiento automático</option>
                    {entry.translationGroupId &&
                      !catalog.groups?.some(
                        ({ id }) => id === entry.translationGroupId,
                      ) && (
                        <option value={entry.translationGroupId}>
                          {entry.translationSource}
                        </option>
                      )}
                    {catalog.groups?.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                  <small>
                    MangaUpdates no identifica el idioma de cada release. Elegí
                    un grupo solo si sabés que publica la traducción inglesa que
                    leés.
                  </small>
                </label>
              )}
          </div>
        )}
      </div>
    </section>
  );
}

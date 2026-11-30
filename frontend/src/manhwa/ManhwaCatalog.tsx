import { useState } from "react";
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
  onLink,
}: {
  entry?: Entry;
  busy: boolean;
  onLink: (id: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState(entry?.title ?? "");
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  return (
    <details className="portal-card manhwa-catalog">
      <summary>
        {entry ? "Vincular con MangaUpdates" : "Añadir desde MangaUpdates"}
      </summary>
      <form
        className="catalog-actions"
        onSubmit={async (event) => {
          event.preventDefault();
          if (loading || busy || query.trim().length < 2) return;
          setLoading(true);
          setError("");
          setResults(null);
          try {
            setResults(await Manhwa.SearchCatalog(query));
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setLoading(false);
          }
        }}
      >
        <input
          aria-label="Buscar en MangaUpdates"
          value={query}
          maxLength={200}
          disabled={loading || busy}
          onChange={(e) => {
            setQuery(e.target.value);
            setResults(null);
          }}
        />
        <button
          disabled={loading || busy || query.trim().length < 2}
          className="secondary"
        >
          Buscar
        </button>
      </form>
      {loading && <p role="status">Buscando en MangaUpdates…</p>}
      {error && <p role="alert">{error}</p>}
      {results?.length === 0 && <p>No hay manhwas que coincidan.</p>}
      {results?.length ? (
        <ul>
          {results.map((result) => (
            <li key={result.id}>
              <button
                type="button"
                className="quiet"
                disabled={busy || loading}
                onClick={() => void onLink(result.id)}
              >
                {entry ? "Vincular" : "Añadir"} · {result.title}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}

export function CatalogSources({
  entry,
  busy,
  localOnly,
  onGroup,
  onRefresh,
}: {
  entry: Entry;
  busy: boolean;
  localOnly: boolean;
  onGroup: (id: string) => void;
  onRefresh: () => void;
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
      <div className="card-heading">
        <h2>Catálogo y traducciones</h2>
        <div className="catalog-actions">
          {catalog.url && (
            <button className="quiet" onClick={() => open(catalog.url)}>
              Ver ficha en MangaUpdates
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
      {error && <p role="alert">{error}</p>}
      {seasons.length > 0 && (
        <div>
          <h3>Temporadas</h3>
          <ol className="manhwa-seasons">
            {seasons.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      )}
      <div className="manhwa-source-columns">
        <div>
          <h3>Traducciones oficiales</h3>
          {catalog.official?.length ? (
            <ul>
              {catalog.official.map((source, i) => (
                <li key={`${source.id}:${i}`}>
                  {source.url ? (
                    <button className="quiet" onClick={() => open(source.url)}>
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
        <div>
          <h3>Grupos de scanlation</h3>
          {catalog.groups?.length ? (
            <ul>
              {catalog.groups.map((group) => (
                <li key={group.id}>
                  {group.url ? (
                    <button className="quiet" onClick={() => open(group.url)}>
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
          {(catalog.groups?.length || entry.translationGroupId) && (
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
                MangaUpdates no identifica el idioma de cada release. Elegí un
                grupo solo si sabés que publica la traducción inglesa que leés.
              </small>
            </label>
          )}
        </div>
      </div>
    </section>
  );
}

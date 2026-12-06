import { useEffect, useRef, useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime";
import type { AnimeImportPreview } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { errorMessage } from "../books/presentation";
import { animeStatuses } from "./AnimeWorkspace";

export default function AnimeImport({
  onBusy,
  localOnly,
}: {
  onBusy: (busy: boolean) => void;
  localOnly: boolean;
}) {
  const [review, setReview] = useState<AnimeImportPreview>();
  const [busy, setBusy] = useState(false);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<number>();
  const [progress, setProgress] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const stop = useRef(false);
  useEffect(() => {
    let active = true;
    API.ReviewImport()
      .then((p) => {
        if (active && p.token) setReview(p);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
      stop.current = true;
    };
  }, []);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  const kept = new Set(review?.kept ?? []);
  const rows = review?.rows ?? [];
  const pending = rows.filter((r) => !kept.has(r.id) && !r.catalog);
  const linked = rows.filter((r) => !kept.has(r.id) && r.catalog).length;
  const visible = rows.filter(
    (r) =>
      (!filter ||
        (kept.has(r.id) ? "kept" : r.catalog ? "linked" : "local") ===
          filter) &&
      `${r.title} ${r.malID ?? ""}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(visible.length / 25) - 1),
  );
  const match = () =>
    run(async () => {
      if (!review) return;
      let current = review;
      let unresolved = 0;
      stop.current = false;
      setMatching(true);
      try {
        for (let i = 0; i < pending.length; i += 12) {
          if (stop.current) break;
          const batch = pending.slice(i, i + 12);
          const end = i + batch.length;
          setProgress(
            `Buscando ${i + 1}–${end} de ${pending.length} · ${unresolved} sin confirmar`,
          );
          try {
            current = await API.MatchImportBatch(
              current.token,
              batch.map((row) => row.id),
            );
            const batchIDs = new Set(batch.map((row) => row.id));
            unresolved += current.rows.filter(
              (row) => batchIDs.has(row.id) && !row.catalog,
            ).length;
            setReview(current);
          } catch (e) {
            const refreshed = await API.ReviewImport();
            if (refreshed.token !== current.token) {
              setReview(refreshed.token ? refreshed : undefined);
              throw e;
            }
            unresolved += batch.length;
          }
          setProgress(
            `${end} de ${pending.length} consultados · ${unresolved} sin confirmar`,
          );
        }
      } finally {
        setMatching(false);
      }
    });
  return (
    <section aria-label="Importar Anime de MyAnimeList">
      <h2>Importar Anime de MyAnimeList</h2>
      <p>
        Revisá qué entradas se agregarán a Anime. Si el catálogo no confirma un
        vínculo, se guardan como fichas locales con su progreso.
      </p>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const next = await API.OpenImport();
            if (next.token) {
              setReview(next);
              setResult(undefined);
              setPage(0);
              setProgress("");
            }
          })
        }
      >
        Abrir exportación XML de Anime
      </button>
      {error && <p role="alert">{error}</p>}
      {result !== undefined && (
        <p role="status">Entradas agregadas: {result}</p>
      )}
      {review && (
        <>
          <h3>Impacto · {review.file}</h3>
          <p>
            {linked} con catálogo · {pending.length} altas locales · {kept.size}{" "}
            existentes que se conservan
          </p>
          <div className="storygraph-toolbar">
            <button
              className="secondary"
              disabled={busy || localOnly || !pending.length}
              onClick={() => void match()}
            >
              Buscar vínculos por ID
            </button>
            {matching && (
              <button
                className="secondary"
                onClick={() => {
                  stop.current = true;
                }}
              >
                Detener búsqueda
              </button>
            )}
            <button
              className="primary"
              disabled={busy || (!linked && !pending.length)}
              onClick={() =>
                void run(async () => {
                  try {
                    setResult(await API.ApplyImport(review.token));
                    setReview(undefined);
                    setProgress("");
                  } catch (e) {
                    const updated = await API.ReviewImport();
                    setReview(updated.token ? updated : undefined);
                    throw e;
                  }
                })
              }
            >
              Aplicar importación
            </button>
          </div>
          {progress && <p role="status">{progress}</p>}
          <div className="storygraph-toolbar">
            <label>
              Buscar en la revisión
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              Resultado
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">Todos</option>
                <option value="linked">Con catálogo</option>
                <option value="local">Alta local</option>
                <option value="kept">Existente</option>
              </select>
            </label>
          </div>
          <ul>
            {visible.slice(currentPage * 25, currentPage * 25 + 25).map((r) => (
              <li key={r.id}>
                <strong>{r.title}</strong> · {r.format} ·{" "}
                {animeStatuses.find(([id]) => id === r.status)?.[1]} ·{" "}
                {r.watched ?? "—"}/{r.total ?? r.catalog?.total ?? "?"} ·{" "}
                {kept.has(r.id)
                  ? "Existente"
                  : r.catalog
                    ? `${r.catalog.title} (${r.catalog.provider})`
                    : "Alta local"}
              </li>
            ))}
          </ul>
          <div className="storygraph-toolbar">
            <button
              className="secondary"
              disabled={!currentPage}
              onClick={() => setPage(currentPage - 1)}
            >
              Anterior
            </button>
            <span>
              {currentPage + 1} / {Math.max(1, Math.ceil(visible.length / 25))}
            </span>
            <button
              className="secondary"
              disabled={(currentPage + 1) * 25 >= visible.length}
              onClick={() => setPage(currentPage + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </section>
  );
}

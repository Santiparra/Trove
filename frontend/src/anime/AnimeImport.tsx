import { useEffect, useRef, useState } from "react";
import * as API from "../../bindings/github.com/Santiparra/Trove/internal/desktop/anime";
import type { AnimeImportPreview } from "../../bindings/github.com/Santiparra/Trove/internal/desktop/models";
import { useBackendText } from "../i18n/useBackendText";
import { errorMessage } from "../books/presentation";
import { useAnimeText } from "./presentation";
import "../storygraph/storygraph.css";

export default function AnimeImport({
  onBusy,
  localOnly,
}: {
  onBusy: (busy: boolean) => void;
  localOnly: boolean;
}) {
  const { tr, statusLabel } = useAnimeText();
  const displayBackend = useBackendText();
  const [review, setReview] = useState<AnimeImportPreview>();
  const [busy, setBusy] = useState(false);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<number>();
  const [backup, setBackup] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [matchingRow, setMatchingRow] = useState("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<
    Awaited<ReturnType<typeof API.Search>>
  >([]);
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
  const updated = new Set(review?.updated ?? []);
  const outcome = (id: string, linked: boolean) =>
    review?.decisions?.[id] === "skip"
      ? "skip"
      : kept.has(id)
        ? "kept"
        : updated.has(id)
          ? "update"
          : review?.decisions?.[id] === "local"
            ? "local"
            : linked
              ? "linked"
              : "pending";
  const outcomes = {
    linked: tr("Linked", "Vinculado"),
    local: tr("Local only", "Alta local"),
    pending: tr("Needs review", "Por revisar"),
    kept: tr("Keep local", "Conservar local"),
    update: tr("Update match", "Actualizar coincidencia"),
    skip: tr("Discarded", "Descartado"),
  };
  const pending = rows.filter(
    (r) => !kept.has(r.id) && !r.catalog && !review?.decisions?.[r.id],
  );
  const changes = rows.filter(
    (r) => !["kept", "skip"].includes(outcome(r.id, !!r.catalog)),
  ).length;
  const visible = rows.filter(
    (r) =>
      (!filter || outcome(r.id, !!r.catalog) === filter) &&
      `${r.title} ${r.malID ?? ""}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(visible.length / 25) - 1),
  );
  async function match() {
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
          tr(
            `Matching ${i + 1}–${end} of ${pending.length} · ${unresolved} unresolved`,
            `Buscando ${i + 1}–${end} de ${pending.length} · ${unresolved} sin confirmar`,
          ),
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
          tr(
            `${end} of ${pending.length} checked · ${unresolved} unresolved`,
            `${end} de ${pending.length} consultados · ${unresolved} sin confirmar`,
          ),
        );
      }
    } finally {
      setMatching(false);
    }
    return current;
  }
  return (
    <section
      className="storygraph-review"
      aria-label={tr(
        "Import Anime from MyAnimeList",
        "Importar Anime de MyAnimeList",
      )}
    >
      <h2>
        {tr("Import Anime from MyAnimeList", "Importar Anime de MyAnimeList")}
      </h2>
      <p>
        {tr(
          "Review the changes before importing. Unmatched entries can be kept locally with their progress or skipped.",
          "Revisá los cambios antes de importar. Podés conservar las entradas sin vínculo con su progreso o descartarlas.",
        )}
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
              setBackup("");
              setConfirmed(false);
              setPage(0);
              setProgress("");
            }
          })
        }
      >
        {tr("Open Anime XML export", "Abrir exportación XML de Anime")}
      </button>
      {error && <p role="alert">{displayBackend(error)}</p>}
      {result !== undefined && (
        <p role="status">
          {tr(`Entries applied: ${result}`, `Entradas aplicadas: ${result}`)}
          {backup && ` · ${backup}`}
        </p>
      )}
      {review && (
        <>
          <h3>
            {tr("Import impact", "Impacto")} · {review.file}
          </h3>
          <div className="storygraph-state-counts">
            {Object.entries(outcomes).map(([id, label]) => (
              <button
                key={id}
                className="secondary"
                data-tone={
                  id === "linked" || id === "update"
                    ? "ready"
                    : id === "pending"
                      ? "waiting"
                      : id === "skip"
                        ? "action"
                        : "neutral"
                }
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(filter === id ? "" : id);
                  setPage(0);
                }}
              >
                <strong>
                  {rows.filter((r) => outcome(r.id, !!r.catalog) === id).length}
                </strong>{" "}
                {label}
              </button>
            ))}
          </div>
          <label>
            {tr("Import policy", "Política de importación")}
            <select
              disabled={busy}
              value={review.policy || "add"}
              onChange={(e) => {
                const policy = e.target.value;
                setConfirmed(false);
                void run(async () =>
                  setReview(
                    await API.ConfigureImport(review.token, policy, "", ""),
                  ),
                );
              }}
            >
              <option value="add">
                {tr("Keep and add", "Conservar y agregar")}
              </option>
              <option value="update">
                {tr(
                  "Keep and update matches",
                  "Conservar y actualizar coincidencias",
                )}
              </option>
              <option value="replace">
                {tr(
                  "Rebuild Anime library",
                  "Reconstruir la biblioteca de Anime",
                )}
              </option>
            </select>
          </label>
          {review.policy === "replace" && (
            <label className="storygraph-replace-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {tr(
                `Replace ${review.removed} existing Anime entries. A SQLite safety copy will be created.`,
                `Reemplazar ${review.removed} entradas existentes de Anime. Se creará una copia de seguridad SQLite.`,
              )}
            </label>
          )}
          <div className="storygraph-toolbar">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    tr(
                      "Discard this import review?",
                      "¿Descartar esta revisión de importación?",
                    ),
                  )
                )
                  return;
                void run(async () => {
                  await API.CloseImport(review.token);
                  setReview(undefined);
                  setProgress("");
                  setMatchingRow("");
                });
              }}
            >
              {tr("Cancel import", "Cancelar importación")}
            </button>
            <button
              className="secondary"
              disabled={busy || localOnly || !pending.length}
              onClick={() =>
                void run(async () => {
                  await match();
                })
              }
            >
              {tr("Find matches by ID", "Buscar vínculos por ID")}
            </button>
            {matching && (
              <button
                className="secondary"
                onClick={() => {
                  stop.current = true;
                }}
              >
                {tr("Stop matching", "Detener búsqueda")}
              </button>
            )}
            <button
              className="primary"
              disabled={
                busy || !changes || (review.policy === "replace" && !confirmed)
              }
              onClick={() =>
                void run(async () => {
                  try {
                    stop.current = false;
                    const reviewed =
                      !localOnly && pending.length ? await match() : review;
                    if (!reviewed || stop.current) return;
                    const applied = await API.ApplyReviewedImport(
                      reviewed.token,
                      confirmed,
                    );
                    setResult(applied.count);
                    setBackup(applied.backup);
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
              {tr("Apply import", "Aplicar importación")}
            </button>
          </div>
          {progress && <p role="status">{progress}</p>}
          <div className="storygraph-toolbar">
            <label>
              {tr("Search review", "Buscar en la revisión")}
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
              {tr("Outcome", "Resultado")}
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">{tr("All", "Todos")}</option>
                {Object.entries(outcomes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ul className="storygraph-grid">
            {visible.slice(currentPage * 25, currentPage * 25 + 25).map((r) => (
              <li key={r.id} className="portal-card storygraph-row">
                <strong>{r.title}</strong> · {r.format} ·{" "}
                {statusLabel(r.status)} · {r.watched ?? "—"}/
                {r.total ?? r.catalog?.total ?? "?"} ·{" "}
                {outcomes[outcome(r.id, !!r.catalog)]}
                {r.catalog && (
                  <small>
                    {r.catalog.title} · {r.catalog.provider}
                  </small>
                )}
                <label>
                  {tr("Row decision", "Decisión de la fila")}
                  <select
                    disabled={busy}
                    value={review.decisions?.[r.id] ?? ""}
                    onChange={(e) => {
                      const decision = e.target.value;
                      void run(async () =>
                        setReview(
                          await API.ConfigureImport(
                            review.token,
                            "",
                            r.id,
                            decision,
                          ),
                        ),
                      );
                    }}
                  >
                    <option value="">
                      {tr(
                        "Automatic (local if unmatched)",
                        "Automática (local si no hay vínculo)",
                      )}
                    </option>
                    <option value="local">
                      {tr(
                        "Keep without a catalog link",
                        "Guardar sin vínculo de catálogo",
                      )}
                    </option>
                    <option value="skip">
                      {tr("Skip this entry", "Descartar esta entrada")}
                    </option>
                  </select>
                </label>
                {!localOnly && outcome(r.id, !!r.catalog) === "pending" && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      setMatchingRow(r.id);
                      setCatalogQuery(r.title);
                      setCatalogResults([]);
                    }}
                  >
                    {tr("Review match", "Conciliar")}
                  </button>
                )}
                {matchingRow === r.id && !localOnly && (
                  <div className="catalog-actions">
                    <label>
                      {tr("Catalog title", "Título en catálogo")}
                      <input
                        type="search"
                        value={catalogQuery}
                        onChange={(e) => {
                          setCatalogQuery(e.target.value);
                          setCatalogResults([]);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy || !catalogQuery.trim()}
                      onClick={() =>
                        void run(async () =>
                          setCatalogResults(
                            (await API.Search(catalogQuery)) ?? [],
                          ),
                        )
                      }
                    >
                      {tr("Search catalog", "Buscar en catálogo")}
                    </button>
                    {catalogResults.map((c) => (
                      <button
                        type="button"
                        key={`${c.provider}:${c.id}`}
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            setReview(
                              await API.LinkImportCandidate(
                                review.token,
                                r.id,
                                c.provider,
                                c.id,
                              ),
                            );
                            setMatchingRow("");
                          })
                        }
                      >
                        {tr("Link", "Vincular")} · {c.title} · {c.format} ·{" "}
                        {c.provider}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="storygraph-toolbar">
            <button
              className="secondary"
              disabled={!currentPage}
              onClick={() => setPage(currentPage - 1)}
            >
              {tr("Previous", "Anterior")}
            </button>
            <span>
              {currentPage + 1} / {Math.max(1, Math.ceil(visible.length / 25))}
            </span>
            <button
              className="secondary"
              disabled={(currentPage + 1) * 25 >= visible.length}
              onClick={() => setPage(currentPage + 1)}
            >
              {tr("Next", "Siguiente")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

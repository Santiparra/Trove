import { useEffect, useMemo, useRef, useState } from "react";
import * as StoryGraph from "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";
import { errorMessage } from "../books/presentation";
import Conciliation, { queueCounts } from "./Conciliation";
import ImportApplication from "./ImportApplication";
import "./storygraph.css";

const destinations = [
  ["", "Sin decidir"],
  ["books", "Libros"],
  ["light-novels", "Novelas ligeras"],
  ["both", "Ambos"],
  ["discard", "Desestimar"],
] as const;
const policies = [
  ["add", "Conservar y agregar"],
  ["update", "Conservar y actualizar coincidencias"],
  ["replace", "Reconstruir"],
] as const;
const pageSize = 40;

export default function StoryGraphReview({
  onBusy,
}: {
  onBusy: (busy: boolean) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState("any");
  const [page, setPage] = useState(0);
  const [bulk, setBulk] = useState<string | null>(null);
  const writing = useRef(false);
  const generation = useRef(0);
  const [matchFilter, setMatchFilter] = useState("");
  const queue = review?.queue;
  useEffect(() => {
    if (queue !== "running") return;
    let active = true,
      polling = false;
    const timer = setInterval(async () => {
      if (writing.current || polling) return;
      const version = generation.current;
      polling = true;
      try {
        const data = await StoryGraph.Current();
        if (active && !writing.current && version === generation.current)
          setReview(data);
      } catch (err) {
        if (active && version === generation.current && !writing.current)
          setError(errorMessage(err));
      } finally {
        polling = false;
      }
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [queue]);

  useEffect(() => {
    let active = true;
    StoryGraph.Current()
      .then((data) => {
        if (active) setReview(data);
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
  }, []);

  async function save(work: () => PromiseLike<Review | null>, opened = false) {
    if (writing.current) return;
    writing.current = true;
    generation.current++;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const next = await work();
      if (next) {
        setReview(next);
        if (opened) {
          setQuery("");
          setDestination("any");
          setPage(0);
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      writing.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (review?.rows ?? []).filter(
      ({ destination: value, fields, isbn, matches }) =>
        (destination === "any" || destination === value) &&
        (!matchFilter ||
          ["books", "light-novels"].some(
            (medium) =>
              (value === medium || value === "both") &&
              (matches?.[medium]?.state || "pending") === matchFilter,
          )) &&
        (!needle ||
          [fields.title, fields.authors, fields["isbn/uid"], isbn].some(
            (field) => field?.toLocaleLowerCase().includes(needle),
          )),
    );
  }, [review, query, destination, matchFilter]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const undecided = review?.rows.filter((row) => !row.destination).length ?? 0;
  const counts = review ? queueCounts(review) : null;
  function applicationBusy(value: boolean) {
    writing.current = value;
    generation.current++;
    setBusy(value);
    onBusy(value);
  }

  return (
    <section className="storygraph" aria-label="Revisión de StoryGraph">
      <div className="page-heading">
        <h1>Importar StoryGraph</h1>
        <button
          className="primary"
          disabled={loading || busy}
          onClick={() => {
            if (
              review &&
              !window.confirm("¿Reemplazar la revisión guardada por otro CSV?")
            )
              return;
            void save(() => StoryGraph.OpenCSV(review?.id ?? ""), true);
          }}
        >
          {review ? "Abrir otro CSV" : "Abrir CSV"}
        </button>
      </div>
      <p className="card-footnote">
        Asigná destinos y elegí una política por biblioteca. La revisión se
        guarda en este perfil. Los cambios se escriben cuando confirmás el
        impacto.
      </p>
      {loading && <p role="status">Cargando revisión guardada…</p>}
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {!loading && !review && (
        <p className="empty-state">
          Elegí un CSV exportado desde StoryGraph para empezar.
        </p>
      )}
      {review && (
        <>
          {counts && (
            <section
              className="portal-card"
              aria-label="Procesamiento de coincidencias"
            >
              <div className="storygraph-toolbar">
                <strong>Conciliación</strong>
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    busy ||
                    (!counts.pending && !counts.waiting && queue !== "running")
                  }
                  onClick={() =>
                    void save(() =>
                      StoryGraph.SetQueue(
                        review.id,
                        queue === "running" ? "paused" : "running",
                      ),
                    )
                  }
                >
                  {queue === "running"
                    ? "Pausar"
                    : queue === "paused"
                      ? "Continuar"
                      : "Buscar coincidencias"}
                </button>
              </div>
              <p className="card-footnote">
                {counts.pending} en cola · {counts.waiting} en espera ·{" "}
                {counts.review} para revisar · {counts.ready} resueltas ·{" "}
                {counts.discarded} descartadas. Las consultas se espacian y
                pueden demorar.
              </p>
              <label>
                Estado de conciliación
                <select
                  value={matchFilter}
                  onChange={(e) => {
                    setMatchFilter(e.target.value);
                    setPage(0);
                    setBulk(null);
                  }}
                >
                  <option value="">Todos</option>
                  <option value="review">Necesita revisión</option>
                  <option value="waiting">En espera</option>
                  <option value="pending">En cola</option>
                  <option value="ready">Resuelta</option>
                  <option value="discarded">Descartada</option>
                </select>
              </label>
            </section>
          )}
          <section
            className="portal-card storygraph-policies"
            aria-label="Políticas por biblioteca"
          >
            <div>
              <h2>{review.fileName}</h2>
              <p>
                {review.rows.length} filas · {undecided} sin decidir
              </p>
            </div>
            <label>
              Política de Libros
              <select
                disabled={busy}
                value={review.booksPolicy}
                onChange={(e) =>
                  void save(() =>
                    StoryGraph.SetPolicies(
                      review.id,
                      e.target.value,
                      review.novelsPolicy,
                    ),
                  )
                }
              >
                {policies.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Política de Novelas ligeras
              <select
                disabled={busy}
                value={review.novelsPolicy}
                onChange={(e) =>
                  void save(() =>
                    StoryGraph.SetPolicies(
                      review.id,
                      review.booksPolicy,
                      e.target.value,
                    ),
                  )
                }
              >
                {policies.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            {(review.booksPolicy === "replace" ||
              review.novelsPolicy === "replace") && (
              <small>
                Reconstruir se aplicará solo al destino elegido y requerirá
                revisar el impacto antes de reemplazarlo.
              </small>
            )}
          </section>
          <ImportApplication
            key={review.id}
            review={review}
            busy={busy}
            onBusy={applicationBusy}
          />
          <div className="storygraph-toolbar">
            <input
              type="search"
              aria-label="Buscar filas de StoryGraph"
              placeholder="Título, autor o ISBN/UID…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
                setBulk(null);
              }}
            />
            <label>
              Destino
              <select
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  setPage(0);
                  setBulk(null);
                }}
              >
                <option value="any">Todos</option>
                {destinations.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Destino en bloque
              <select
                disabled={busy || !filtered.length}
                value={bulk ?? "choose"}
                onChange={(e) =>
                  setBulk(e.target.value === "choose" ? null : e.target.value)
                }
              >
                <option value="choose">Elegí un destino…</option>
                {destinations.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={busy || bulk === null || !filtered.length}
              onClick={() => {
                if (bulk === null) return;
                const numbers = filtered.map((row) => row.number);
                void save(() =>
                  StoryGraph.SetDestinations(review.id, bulk, numbers),
                );
                setBulk(null);
              }}
            >
              Asignar a {filtered.length} filas filtradas
            </button>
          </div>
          {filtered.length ? (
            <ul className="storygraph-grid">
              {filtered
                .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                .map((row) => {
                  const f = row.fields;
                  return (
                    <li className="portal-card storygraph-row" key={row.number}>
                      <div className="storygraph-work">
                        <span className="storygraph-cover" aria-hidden="true">
                          ▤
                        </span>
                        <div>
                          <h3>{f.title}</h3>
                          <p>
                            {f.authors || "Autoría sin dato"} · fila{" "}
                            {row.number}
                          </p>
                          <small>
                            {f["read status"] || "Sin estado"}
                            {f["isbn/uid"] && (
                              <>
                                {" "}
                                · {row.isbn ? "ISBN" : "UID"}: {f["isbn/uid"]}
                              </>
                            )}{" "}
                            {row.rating != null && (
                              <>
                                {" "}
                                · {f["star rating"]}/5 → {row.rating}/10
                                {row.ratingAdjusted && " (ajustado)"}
                              </>
                            )}
                          </small>
                        </div>
                      </div>
                      <details>
                        <summary>Datos del CSV</summary>
                        <dl>
                          {Object.entries(f)
                            .filter(
                              ([key]) => key !== "title" && key !== "authors",
                            )
                            .map(([key, value]) => (
                              <div key={key}>
                                <dt>{fieldLabels[key] ?? key}</dt>
                                <dd>{value}</dd>
                              </div>
                            ))}
                        </dl>
                      </details>
                      {(["books", "light-novels"] as const)
                        .filter(
                          (medium) =>
                            row.destination === medium ||
                            row.destination === "both",
                        )
                        .map((medium) => (
                          <Conciliation
                            key={`${review.id}:${medium}`}
                            medium={medium}
                            title={f.title ?? ""}
                            match={row.matches?.[medium]}
                            busy={busy}
                            decide={(target) =>
                              void save(() =>
                                StoryGraph.Decide(
                                  review.id,
                                  row.number,
                                  medium,
                                  target,
                                ),
                              )
                            }
                          />
                        ))}
                      <div
                        className="storygraph-destinations"
                        role="group"
                        aria-label={`Destino de la fila ${row.number}`}
                      >
                        {destinations.map(([value, text]) => (
                          <button
                            type="button"
                            className="secondary"
                            key={value}
                            aria-pressed={row.destination === value}
                            disabled={busy || row.destination === value}
                            onClick={() =>
                              void save(() =>
                                StoryGraph.SetDestinations(review.id, value, [
                                  row.number,
                                ]),
                              )
                            }
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
            </ul>
          ) : (
            <p className="empty-state">
              No hay filas que coincidan con estos filtros.
            </p>
          )}
          {pageCount > 1 && (
            <nav
              className="storygraph-toolbar"
              aria-label="Páginas de revisión"
            >
              <button
                className="secondary"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                Anterior
              </button>
              <span>
                {currentPage + 1} de {pageCount} páginas
              </span>
              <button
                className="secondary"
                disabled={currentPage + 1 >= pageCount}
                onClick={() => setPage(currentPage + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

const fieldLabels: Record<string, string> = {
  "isbn/uid": "ISBN/UID",
  contributors: "Colaboradores",
  format: "Formato",
  "read status": "Estado",
  "date added": "Agregado en StoryGraph",
  "last date read": "Última lectura",
  "dates read": "Fechas de lectura",
  "read count": "Cantidad de lecturas registrada",
  "star rating": "Puntaje original",
  review: "Reseña",
  tags: "Etiquetas",
  "owned?": "En propiedad",
};
